import { Injectable } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { createHmac, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { AuditService } from '../audit/audit.service.js';
import type { GuardianActor, StaffActor } from '../auth/actor.js';
import { type GateActor, GateDoorService } from '../auth/gate-door.service.js';
import { SessionService } from '../auth/session.service.js';
import { phone as readPhone } from '../common/arabic.js';
import { dayBounds, localDay } from '../common/clock.js';
import { notFound, Problem } from '../common/problem.js';
import { seal, unseal } from '../common/secret.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import { DayService } from '../day/day.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { QueueService } from '../visits/queue.service.js';
import { earliest, VisitsService } from '../visits/visits.service.js';
import type { Arrival, GateCall, NewGate, WhoIsHere } from './gate.schemas.js';
import { TrackerService } from './tracker.service.js';

const minute = 60_000;
/** The code on the screen changes this often, and the last one still works, so a photo of it is soon worth nothing. */
const codeLife = 5 * minute;
const passLife = 5 * minute;
const wrong = { seconds: 15 * 60, perGate: 30, perPhone: 5 };
/** A doctor who would then probably stay late takes no more turns at the entrance. Reception still may. */
const fullAt = 0.5;

/** The entrance: a family checks in, or takes a turn, without waiting for reception. */
@Injectable()
export class GateService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly doors: GateDoorService,
    private readonly settings: SettingsService,
    private readonly days: DayService,
    private readonly visits: VisitsService,
    private readonly queue: QueueService,
    private readonly tracker: TrackerService,
  ) {}

  list() {
    return this.database.gate.findMany({
      where: { closedAt: null },
      select: { id: true, name: true, openedAt: true, seenAt: true },
      orderBy: { id: 'asc' },
    });
  }

  /** The device stays in a public place, so the staff session on it ends. */
  async open(actor: StaffActor, { name }: NewGate, request: FastifyRequest, reply: FastifyReply) {
    const { token, keyHash } = this.doors.newKey();
    const gate = await this.database.write(async (tx) => {
      const made = await tx.gate.create({ data: { name, keyHash, openedById: actor.id } });
      await this.audit.record(tx, actor, { action: 'gate_opened', type: 'Gate', id: made.id, after: { name } });
      return made;
    });
    this.doors.remember(reply, token);
    await this.sessions.close(request, reply);
    return { id: gate.id };
  }

  async close(actor: StaffActor, id: number): Promise<void> {
    await this.database.write(async (tx) => {
      const { count } = await tx.gate.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date() } });
      if (!count) throw notFound();
      await this.audit.record(tx, actor, { action: 'gate_closed', type: 'Gate', id });
    });
  }

  async state({ id, name }: GateActor) {
    const step = this.step();
    const link = `${this.config.publicUrl}/parent/arrive/${id}.${step}.${this.sign(id, step)}`;
    return {
      name,
      code: { link, picture: await QRCode.toDataURL(link, { margin: 1 }), until: new Date((step + 1) * codeLife) },
    };
  }

  /** Both the phone and the date of birth must fit, and a wrong one is not named. */
  async find(gate: GateActor, { phone: typed, birthDate }: WhoIsHere) {
    const phone = readPhone(typed, this.config.phoneCountry);
    if (!phone) throw new Problem('check_fields', 422, { phone: 'not_a_phone' });
    const [ofGate, ofPhone] = [`gate-wrong:${gate.id}`, `gate-wrong-phone:${this.mark(phone)}`];
    const [gateTries, phoneTries] = await this.redis.mget(ofGate, ofPhone);
    if (Number(gateTries) >= wrong.perGate || Number(phoneTries) >= wrong.perPhone) throw new Problem('locked', 429);

    const links = await this.database.patientGuardian.findMany({
      where: { guardian: { phone, archivedAt: null }, patient: { birthDate: new Date(birthDate), archivedAt: null } },
      select: { patientId: true, guardianId: true, patient: { select: { fullName: true } } },
    });
    if (!links.length) {
      await Promise.all([this.redis.count(ofGate, wrong.seconds), this.redis.count(ofPhone, wrong.seconds)]);
      throw new Problem('gate_unknown', 404);
    }
    return this.choices(links);
  }

  async scanned(me: GuardianActor, code: string) {
    await this.checkCode(code);
    return this.choices(
      await this.database.patientGuardian.findMany({
        where: { guardianId: me.id, patient: { archivedAt: null } },
        select: { patientId: true, guardianId: true, patient: { select: { fullName: true } } },
        orderBy: { patientId: 'asc' },
      }),
    );
  }

  async arrive(ip: string, input: Arrival) {
    const { patientId, guardianId } = this.readPass(input.pass);
    const link = await this.database.patientGuardian.findUnique({
      where: { patientId_guardianId: { patientId, guardianId } },
      select: { guardian: { select: { fullName: true, archivedAt: true } } },
    });
    if (!link || link.guardian.archivedAt) throw notFound();
    return this.enter(
      { kind: 'guardian', id: guardianId, name: link.guardian.fullName, ip },
      patientId,
      input.doctorId,
    );
  }

  async arriveByPhone(me: GuardianActor, code: string, input: Arrival) {
    await this.checkCode(code);
    const { patientId, guardianId } = this.readPass(input.pass);
    if (guardianId !== me.id) throw notFound();
    return this.enter(me, patientId, input.doctorId);
  }

  /** Pressed twice, or by two people of one family, it is still one call. */
  async call(gate: GateActor, { kind }: GateCall): Promise<void> {
    await this.database.write(async (tx) => {
      await tx.$queryRaw`SELECT id FROM gates WHERE id = ${gate.id} FOR UPDATE`;
      if (await tx.gateCall.count({ where: { gateId: gate.id, kind, answeredAt: null } })) return;
      await tx.gateCall.create({ data: { gateId: gate.id, kind } });
    });
    this.queue.changed();
  }

  calls() {
    return this.database.gateCall.findMany({
      where: { answeredAt: null },
      select: { id: true, kind: true, createdAt: true, gate: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
  }

  async answer(actor: StaffActor, id: number): Promise<void> {
    const { count } = await this.database.gateCall.updateMany({
      where: { id, answeredAt: null },
      data: { answeredAt: new Date(), answeredById: actor.id },
    });
    if (!count && !(await this.database.gateCall.count({ where: { id } }))) throw notFound();
    this.queue.changed();
  }

  private async enter(actor: GuardianActor, patientId: number, doctorId?: number) {
    if (doctorId === undefined) return this.tracker.ticket(await this.visits.arrive(actor, patientId));
    const doctor = (await this.doctors()).find(({ id }) => id === doctorId);
    if (!doctor) throw new Problem('gate_turns_closed', 409);
    if (doctor.isFull) throw new Problem('doctor_full', 409);
    const { id } = await this.visits.walkIn(actor, { patientId, doctorId, type: 'ROUTINE', note: null });
    return this.tracker.ticket(id);
  }

  /** The first name is enough for a family to know their patient, and little for anyone who reads along. */
  private async choices(links: { patientId: number; guardianId: number; patient: { fullName: string } }[]) {
    const { from, to } = dayBounds(localDay(new Date(), this.config.timezone), this.config.timezone);
    const visits = await this.database.visit.findMany({
      where: {
        patientId: { in: links.map(({ patientId }) => patientId) },
        startsAt: { gte: from, lt: to },
        status: { in: ['SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] },
      },
      select: { patientId: true, startsAt: true, status: true, doctor: { select: { name: true, title: true } } },
      orderBy: { startsAt: 'asc' },
    });
    const patients = links.map(({ patientId, guardianId, patient }) => {
      const own = visits.filter((visit) => visit.patientId === patientId);
      const visit = own.find(({ status }) => status !== 'SCHEDULED') ?? own[0];
      return {
        pass: this.pass(patientId, guardianId),
        name: patient.fullName.split(' ')[0],
        visit: visit
          ? {
              startsAt: visit.startsAt,
              doctor: [visit.doctor.title, visit.doctor.name].filter(Boolean).join(' '),
              isHere: visit.status !== 'SCHEDULED',
              opensAt: new Date(visit.startsAt.getTime() - earliest),
            }
          : null,
      };
    });
    return { patients, doctors: patients.some(({ visit }) => !visit) ? await this.doctors() : [] };
  }

  /** Who can take one more patient now, and how long that patient would wait. The shortest wait comes first. */
  private async doctors() {
    if (!(await this.settings.read()).gate_turns) return [];
    const day = localDay(new Date(), this.config.timezone);
    const working = (await this.days.today()).filter(({ closesAt }) => closesAt);
    const all = await Promise.all(
      working.map(async ({ doctor }) => {
        const { now } = await this.days.fits(doctor.id, day);
        if (!now) return [];
        const name = [doctor.title, doctor.name].filter(Boolean).join(' ');
        return [{ id: doctor.id, name, wait: Math.round(now.ownWait / 5) * 5, isFull: now.lateChance >= fullAt }];
      }),
    );
    return all.flat().toSorted((one, two) => Number(one.isFull) - Number(two.isFull) || one.wait - two.wait);
  }

  private pass = (patientId: number, guardianId: number): string =>
    seal(JSON.stringify({ use: 'gate', patientId, guardianId, until: Date.now() + passLife }), this.config.key);

  private readPass(pass: string): { patientId: number; guardianId: number } {
    let read: { use?: string; patientId: number; guardianId: number; until: number };
    try {
      read = JSON.parse(unseal(pass, this.config.key));
    } catch {
      throw new Problem('gate_start_again', 409);
    }
    if (read.use !== 'gate' || read.until < Date.now()) throw new Problem('gate_start_again', 409);
    return read;
  }

  /** Proves that the family stands at the entrance, or did a few minutes ago. */
  private async checkCode(code: string): Promise<void> {
    const [, id, step, mark] = /^(\d{1,9})\.(\d{1,12})\.([\w-]{16})$/.exec(code) ?? [];
    const age = this.step() - Number(step);
    const isRight =
      mark !== undefined &&
      (age === 0 || age === 1) &&
      timingSafeEqual(Buffer.from(mark), Buffer.from(this.sign(Number(id), Number(step))));
    if (!isRight || !(await this.database.gate.count({ where: { id: Number(id), closedAt: null } }))) {
      throw new Problem('gate_code_old', 409);
    }
  }

  private step = (): number => Math.floor(Date.now() / codeLife);
  private sign = (id: number, step: number): string => this.mark(`gate:${id}:${step}`).slice(0, 16);
  private mark = (text: string): string => createHmac('sha256', this.config.key).update(text).digest('base64url');
}
