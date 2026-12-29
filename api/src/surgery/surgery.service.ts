import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { addDays, dayBounds, daysBetween, isoDay, localDay, momentAt } from '../common/clock.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { Prisma, Surgery } from '../generated/prisma/client.js';
import type { SafetyStep, SurgeryStatus, Urgency } from '../generated/prisma/enums.js';
import { checklist, stepOf } from './checklist.js';
import { Durations } from './durations.js';
import {
  bookedMinutes,
  type Busy,
  firstCome,
  type Opening,
  type Plan,
  planSurgeries,
  type Waiting,
  type World,
} from './plan.js';
import type {
  CheckItems,
  PlaceInput,
  PlanChoice,
  PlanFilter,
  SurgeryFilter,
  SurgeryInput,
  SurgeryStep,
  TeamInput,
} from './surgery.schemas.js';

/** These hold their theatre, their people and their machines. */
const holding: SurgeryStatus[] = ['SCHEDULED', 'IN_THEATRE'];
const next: Record<SurgeryStatus, SurgeryStep['to'][]> = {
  REQUESTED: ['CANCELLED'],
  SCHEDULED: ['REQUESTED', 'IN_THEATRE', 'CANCELLED'],
  IN_THEATRE: ['RECOVERY'],
  RECOVERY: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};
const weights: Record<Urgency, number> = { PLANNED: 1, URGENT: 5, EMERGENCY: 25 };
const learnDays = 730;

const name = { select: { id: true, nameAr: true, nameEn: true } } as const;
const person = { select: { id: true, name: true, title: true } } as const;
const shown = {
  id: true,
  side: true,
  urgency: true,
  status: true,
  wantedBy: true,
  minutes: true,
  startsAt: true,
  endsAt: true,
  enteredAt: true,
  leftAt: true,
  completedAt: true,
  cancelReason: true,
  version: true,
  admissionId: true,
  patient: { select: { id: true, fullName: true, birthDate: true, sex: true } },
  procedure: name,
  surgeon: person,
  theatre: { select: { id: true, name: true } },
} as const satisfies Prisma.SurgerySelect;

@Injectable()
export class SurgeryService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** One day in the theatres, one patient's surgeries, or everything in one state. */
  list({ day, status, patientId }: SurgeryFilter) {
    const bounds = day ? dayBounds(day, this.config.timezone) : undefined;
    return this.database.surgery.findMany({
      where: { status, patientId, startsAt: bounds && { gte: bounds.from, lt: bounds.to } },
      select: shown,
      orderBy: day ? [{ startsAt: 'asc' }] : [{ wantedBy: 'asc' }, { id: 'asc' }],
      take: 300,
    });
  }

  async one(actor: StaffActor, id: number) {
    const found = await this.database.surgery.findUnique({
      where: { id },
      select: {
        ...shown,
        note: true,
        report: true,
        team: { select: { part: true, user: person } },
        checks: { select: { item: true, step: true, doneAt: true, doneBy: { select: { name: true } } } },
      },
    });
    if (!found) throw notFound();
    const { note, report, ...rest } = found;
    const mayRead = actor.can.has('surgery.team');
    return { ...rest, checklist, ...(mayRead && { note, report }) };
  }

  create(actor: StaffActor, { team, minutes, ...input }: SurgeryInput) {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'patients', input.patientId))) throw notFound();
      const patient = await tx.patient.findUniqueOrThrow({ where: { id: input.patientId } });
      if (patient.archivedAt) throw new Problem('patient_archived', 409);
      const procedure = await tx.procedure.findUnique({ where: { id: input.procedureId } });
      if (!procedure?.isActive) throw new Problem('check_fields', 422, { procedureId: 'not_offered' });
      if (procedure.hasSide !== (input.side !== 'NONE'))
        throw new Problem('check_fields', 422, { side: procedure.hasSide ? 'needed' : 'has_no_side' });
      if (input.admissionId) {
        const where = { id: input.admissionId, openPatientId: input.patientId };
        if (!(await tx.admission.count({ where })))
          throw new Problem('check_fields', 422, { admissionId: 'not_admitted' });
      }
      await this.checkPeople(tx, input.surgeonId, team);
      const surgery = await tx.surgery.create({
        data: {
          ...input,
          minutes: minutes ?? procedure.minutes,
          price: procedure.price,
          createdById: actor.id,
          team: { create: team },
        },
      });
      await this.audit.record(tx, actor, {
        action: 'surgery_asked',
        type: 'Surgery',
        id: surgery.id,
        after: { ...input, team },
      });
      return { id: surgery.id };
    });
  }

  setTeam(actor: StaffActor, id: number, { team, version }: TeamInput): Promise<void> {
    return this.database.write(async (tx) => {
      const surgery = await this.hold(tx, id, version);
      if (surgery.status !== 'REQUESTED' && surgery.status !== 'SCHEDULED') throw new Problem('wrong_step', 409);
      await this.checkPeople(tx, surgery.surgeonId, team);
      const before = await tx.surgeryMember.findMany({
        where: { surgeryId: id },
        select: { userId: true, part: true },
      });
      await tx.surgeryMember.deleteMany({ where: { surgeryId: id } });
      await tx.surgeryMember.createMany({ data: team.map((member) => ({ ...member, surgeryId: id })) });
      if (surgery.startsAt) await this.refuseClash(tx, surgery, surgery.theatreId!, surgery.startsAt, surgery.endsAt!);
      await this.save(tx, id, {});
      await this.audit.record(tx, actor, {
        action: 'team_changed',
        type: 'Surgery',
        id,
        before: { team: before },
        after: { team },
      });
    });
  }

  place(actor: StaffActor, id: number, input: PlaceInput): Promise<void> {
    return this.database.write((tx) => this.put(tx, actor, id, input));
  }

  /** The whole plan or nothing. Each place is checked again, because time has passed since it was made. */
  placeAll(actor: StaffActor, { choices }: PlanChoice): Promise<void> {
    return this.database.write(async (tx) => {
      for (const { surgeryId, ...input } of choices.toSorted((one, two) => one.surgeryId - two.surgeryId))
        await this.put(tx, actor, surgeryId, input);
    });
  }

  private async put(tx: Tx, actor: StaffActor, id: number, { theatreId, startsAt, minutes, version }: PlaceInput) {
    const surgery = await this.hold(tx, id, version);
    if (surgery.status !== 'REQUESTED' && surgery.status !== 'SCHEDULED') throw new Problem('wrong_step', 409);
    if (startsAt.getTime() <= Date.now() - 5 * 60_000)
      throw new Problem('check_fields', 422, { startsAt: 'in_the_past' });
    const length = minutes ?? surgery.minutes;
    const endsAt = new Date(startsAt.getTime() + length * 60_000);
    await this.refuseClash(tx, surgery, theatreId, startsAt, endsAt);
    await this.save(tx, id, { theatreId, startsAt, endsAt, minutes: length, status: 'SCHEDULED' });
    await this.audit.record(tx, actor, {
      action: 'surgery_placed',
      type: 'Surgery',
      id,
      before: { theatreId: surgery.theatreId, startsAt: surgery.startsAt, minutes: surgery.minutes },
      after: { theatreId, startsAt, minutes: length },
    });
  }

  /** Confirms lines of the safety checklist. A pause opens only when the one before it is complete. */
  check(actor: StaffActor, id: number, { items }: CheckItems): Promise<void> {
    return this.database.write(async (tx) => {
      const surgery = await this.hold(tx, id);
      const done = await this.doneItems(tx, id);
      for (const item of new Set(items)) {
        const step = stepOf.get(item)!;
        const isOpen =
          step === 'SIGN_IN'
            ? surgery.status === 'SCHEDULED'
            : surgery.status === 'IN_THEATRE' && (step === 'TIME_OUT' || this.isDone('TIME_OUT', done));
        if (!isOpen) throw new Problem('check_not_open', 409);
        if (done.has(item)) continue;
        await tx.safetyCheck.create({ data: { surgeryId: id, item, step, doneById: actor.id } });
        done.add(item);
      }
      await this.audit.record(tx, actor, { action: 'safety_checked', type: 'Surgery', id, after: { items } });
    });
  }

  /** No patient enters before the first pause is complete, or leaves before the last. */
  step(actor: StaffActor, id: number, { to, reason, report, version }: SurgeryStep): Promise<void> {
    const forPlanner = to === 'REQUESTED' || to === 'CANCELLED';
    if (!actor.can.has(forPlanner ? 'surgery.plan' : 'surgery.team')) throw forbidden();
    if (to === 'COMPLETED' && !actor.can.has('medical')) throw forbidden();
    return this.database.write(async (tx) => {
      const surgery = await this.hold(tx, id, version);
      if (!next[surgery.status].includes(to))
        throw new Problem('wrong_step', 409, undefined, { from: surgery.status, to });
      const now = new Date();
      const data: Prisma.SurgeryUncheckedUpdateInput = { status: to };
      if (to === 'REQUESTED') Object.assign(data, { theatreId: null, startsAt: null, endsAt: null });
      if (to === 'CANCELLED') {
        if (!reason) throw new Problem('check_fields', 422, { reason: 'needed' });
        data.cancelReason = reason;
      }
      if (to === 'IN_THEATRE') {
        if (!this.isDone('SIGN_IN', await this.doneItems(tx, id))) throw new Problem('safety_first', 409);
        await lock(tx, 'theatres', surgery.theatreId!);
        const where = { theatreId: surgery.theatreId, status: 'IN_THEATRE' as const };
        if (await tx.surgery.count({ where })) throw new Problem('theatre_busy', 409);
        data.enteredAt = now;
      }
      if (to === 'RECOVERY') {
        const done = await this.doneItems(tx, id);
        if (!this.isDone('TIME_OUT', done) || !this.isDone('SIGN_OUT', done)) throw new Problem('safety_first', 409);
        data.leftAt = now;
      }
      if (to === 'COMPLETED') {
        if (!report) throw new Problem('check_fields', 422, { report: 'needed' });
        Object.assign(data, { report, completedAt: now });
      }
      if (to === 'REQUESTED') await tx.safetyCheck.deleteMany({ where: { surgeryId: id } });
      await this.save(tx, id, data);
      await this.audit.record(tx, actor, {
        action: 'step',
        type: 'Surgery',
        id,
        before: { status: surgery.status },
        after: { status: to, ...(reason && { reason }) },
      });
    });
  }

  /** The best days, theatres and times for everything that waits, beside what first come, first served would do. */
  async plan({ from, days }: PlanFilter) {
    const zone = this.config.timezone;
    const today = localDay(new Date(), zone);
    const first = from && from > today ? from : addDays(today, 1);
    const { surgeries, world, theatres } = await this.gather(first, days);
    const plan = planSurgeries(
      world,
      surgeries.map(({ waiting }) => waiting),
      days,
    );
    const plain = firstCome(
      world,
      surgeries.map(({ waiting }) => waiting),
      days,
    );
    const about = new Map(surgeries.map(({ row, waiting }) => [row.id, { row, waiting }]));
    const nameOf = new Map(theatres.map((theatre) => [theatre.id, theatre.name]));
    const zero = momentAt(first, 0, zone).getTime();
    const grade = ({ places, left }: Plan) => {
      const late = places.map(({ id, day }) => Math.max(0, day - about.get(id)!.waiting.wanted));
      const minutes = places.reduce((sum, { start, end }) => sum + end - start, 0);
      return {
        placed: places.length,
        left: left.length,
        late: late.filter(Boolean).length,
        lateDays: late.reduce((sum, one) => sum + one, 0),
        minutes,
      };
    };
    return {
      from: first,
      days,
      places: plan.places
        .toSorted((one, two) => one.start - two.start || one.theatreId - two.theatreId)
        .map(({ id, theatreId, start, end }) => ({
          surgery: about.get(id)!.row,
          theatreId,
          theatre: nameOf.get(theatreId)!,
          startsAt: new Date(zero + start * 60_000),
          endsAt: new Date(zero + end * 60_000),
          minutes: end - start,
        })),
      left: plan.left.map((id) => about.get(id)!.row),
      grade: grade(plan),
      plain: grade(plain),
    };
  }

  /** How much each theatre was used, and how far the booked lengths were from the real ones. */
  async use(from: string, to: string) {
    const zone = this.config.timezone;
    const [start, end] = [dayBounds(from, zone).from, dayBounds(to, zone).to];
    const [theatres, done] = await Promise.all([
      this.database.theatre.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } }),
      this.database.surgery.findMany({
        where: { startsAt: { gte: start, lt: end }, enteredAt: { not: null }, leftAt: { not: null } },
        select: { theatreId: true, startsAt: true, minutes: true, enteredAt: true, leftAt: true },
        take: 20_000,
      }),
    ]);
    return theatres.map(({ id, name: title, openMinute, closeMinute }) => {
      const own = done.filter(({ theatreId }) => theatreId === id);
      const real = own.map(({ enteredAt, leftAt }) => (leftAt!.getTime() - enteredAt!.getTime()) / 60_000);
      const workDays = new Set(own.map(({ startsAt }) => localDay(startsAt!, zone))).size;
      const open = workDays * (closeMinute - openMinute);
      const sum = real.reduce((total, one) => total + one, 0);
      const miss = own.reduce((total, { minutes }, index) => total + Math.abs(real[index] - minutes), 0);
      return {
        id,
        name: title,
        surgeries: own.length,
        minutes: Math.round(sum),
        used: open ? Math.round((1000 * sum) / open) / 10 : null,
        startedLate: own.filter(({ startsAt, enteredAt }) => enteredAt!.getTime() - startsAt!.getTime() > 15 * 60_000)
          .length,
        averageMiss: own.length ? Math.round(miss / own.length) : null,
      };
    });
  }

  private async gather(first: string, days: number) {
    const zone = this.config.timezone;
    const zero = momentAt(first, 0, zone).getTime();
    const minuteOf = (at: Date) => (at.getTime() - zero) / 60_000;
    const range = { gte: new Date(zero - 86_400_000), lt: momentAt(addDays(first, days), 0, zone) };
    const [rows, theatres, machines, booked, past] = await Promise.all([
      this.database.surgery.findMany({
        where: { status: 'REQUESTED' },
        select: {
          ...shown,
          createdAt: true,
          team: { select: { userId: true } },
          procedure: { select: { ...name.select, equipment: { select: { equipmentId: true } } } },
        },
        orderBy: [{ wantedBy: 'asc' }, { id: 'asc' }],
        take: 200,
      }),
      this.database.theatre.findMany({ where: { isActive: true }, orderBy: { id: 'asc' } }),
      this.database.equipment.findMany(),
      this.database.surgery.findMany({
        where: { status: { in: holding }, startsAt: range },
        select: {
          theatreId: true,
          surgeonId: true,
          patientId: true,
          startsAt: true,
          endsAt: true,
          team: { select: { userId: true } },
          procedure: { select: { equipment: { select: { equipmentId: true } } } },
        },
      }),
      this.database.surgery.findMany({
        where: {
          status: { in: ['RECOVERY', 'COMPLETED'] },
          startsAt: { gte: new Date(Date.now() - learnDays * 86_400_000) },
          leftAt: { not: null },
        },
        select: { procedureId: true, surgeonId: true, minutes: true, enteredAt: true, leftAt: true },
        orderBy: { startsAt: 'desc' },
        take: 20_000,
      }),
    ]);
    const people = [...new Set(rows.flatMap((row) => [row.surgeon.id, ...row.team.map(({ userId }) => userId)]))];
    const [visits, absences] = await Promise.all([
      this.database.visit.findMany({
        where: {
          doctorId: { in: people },
          startsAt: range,
          status: { in: ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] },
        },
        select: { doctorId: true, startsAt: true, endsAt: true },
      }),
      this.database.doctorAbsence.findMany({
        where: {
          doctorId: { in: people },
          endsOn: { gte: new Date(first) },
          startsOn: { lte: new Date(addDays(first, days)) },
        },
      }),
    ]);

    const world: World = {
      openings: [],
      theatreBusy: new Map(),
      personBusy: new Map(),
      patientBusy: new Map(),
      equipmentBusy: new Map(),
      equipmentCount: new Map(machines.map(({ id, count }) => [id, count])),
    };
    const add = (map: Map<number, Busy[]>, id: number, start: number, end: number) => {
      const list = map.get(id);
      if (list) list.push({ start, end });
      else map.set(id, [{ start, end }]);
    };
    for (const one of booked) {
      const [start, end] = [minuteOf(one.startsAt!), minuteOf(one.endsAt!)];
      add(world.theatreBusy, one.theatreId!, start, end);
      add(world.patientBusy, one.patientId, start, end);
      for (const id of [one.surgeonId, ...one.team.map(({ userId }) => userId)]) add(world.personBusy, id, start, end);
      for (const { equipmentId } of one.procedure.equipment) add(world.equipmentBusy, equipmentId, start, end);
    }
    for (const { doctorId, startsAt, endsAt } of visits)
      add(world.personBusy, doctorId, minuteOf(startsAt), minuteOf(endsAt));
    for (const { doctorId, startsOn, endsOn } of absences) {
      const [away, back] = [momentAt(isoDay(startsOn), 0, zone), momentAt(addDays(isoDay(endsOn), 1), 0, zone)];
      add(world.personBusy, doctorId, minuteOf(away), minuteOf(back));
    }
    for (let day = 0; day < days; day++) {
      const text = addDays(first, day);
      for (const { id, departmentId, openMinute, closeMinute, turnoverMinutes } of theatres) {
        const [open, close] = [openMinute, closeMinute].map((minute) => minuteOf(momentAt(text, minute, zone)));
        world.openings.push({
          theatreId: id,
          departmentId,
          day,
          open,
          close,
          turnover: turnoverMinutes,
        } satisfies Opening);
      }
    }

    const durations = new Durations(
      past.map(({ enteredAt, leftAt, minutes, ...one }) => ({
        ...one,
        booked: minutes,
        minutes: (leftAt!.getTime() - enteredAt!.getTime()) / 60_000,
      })),
    );
    const surgeries = rows.map(({ team, createdAt, procedure: { equipment, ...procedure }, ...row }) => {
      const waiting: Waiting = {
        id: row.id,
        patientId: row.patient.id,
        people: [row.surgeon.id, ...team.map(({ userId }) => userId)],
        equipment: equipment.map(({ equipmentId }) => equipmentId),
        length: durations.of(procedure.id, row.surgeon.id, row.minutes),
        wanted: daysBetween(new Date(first), row.wantedBy),
        weight: weights[row.urgency],
        asked: createdAt.getTime() + row.id / 1e6,
      };
      return { row: { ...row, procedure, expected: bookedMinutes(waiting.length) }, waiting };
    });
    return { surgeries, world, theatres };
  }

  /** Everything that one place needs must be free: the theatre, each person, the patient and each machine. */
  private async refuseClash(tx: Tx, surgery: Surgery, theatreId: number, startsAt: Date, endsAt: Date): Promise<void> {
    if (!(await lock(tx, 'theatres', theatreId)))
      throw new Problem('check_fields', 422, { theatreId: 'not_available' });
    const theatre = await tx.theatre.findUniqueOrThrow({ where: { id: theatreId } });
    if (!theatre.isActive) throw new Problem('check_fields', 422, { theatreId: 'not_available' });
    const zone = this.config.timezone;
    const day = localDay(startsAt, zone);
    const [open, close] = [theatre.openMinute, theatre.closeMinute].map((minute) => momentAt(day, minute, zone));
    // An emergency may open a theatre at night.
    if (surgery.urgency !== 'EMERGENCY' && (startsAt < open || endsAt > close))
      throw new Problem('theatre_closed', 409);

    const team = await tx.surgeryMember.findMany({ where: { surgeryId: surgery.id }, select: { userId: true } });
    const people = [surgery.surgeonId, ...team.map(({ userId }) => userId)].toSorted((one, two) => one - two);
    for (const id of people) await lock(tx, 'users', id);
    await lock(tx, 'patients', surgery.patientId);
    const needs = await tx.procedureEquipment.findMany({
      where: { procedureId: surgery.procedureId },
      include: { equipment: true },
      orderBy: { equipmentId: 'asc' },
    });
    for (const { equipmentId } of needs) await lock(tx, 'equipment', equipmentId);

    const others = { id: { not: surgery.id }, status: { in: holding } };
    const during = { startsAt: { lt: endsAt }, endsAt: { gt: startsAt } };
    const gap = theatre.turnoverMinutes * 60_000;
    const near = {
      startsAt: { lt: new Date(endsAt.getTime() + gap) },
      endsAt: { gt: new Date(startsAt.getTime() - gap) },
    };
    if (await tx.surgery.count({ where: { ...others, ...near, theatreId } })) throw new Problem('theatre_busy', 409);
    if (await tx.surgery.count({ where: { ...others, ...during, patientId: surgery.patientId } }))
      throw new Problem('patient_busy', 409);
    const busy = await tx.surgery.count({
      where: {
        ...others,
        ...during,
        OR: [{ surgeonId: { in: people } }, { team: { some: { userId: { in: people } } } }],
      },
    });
    const seeing = await tx.visit.count({
      where: {
        doctorId: { in: people },
        status: { in: ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] },
        ...during,
      },
    });
    const date = new Date(day);
    const away = await tx.doctorAbsence.count({
      where: { doctorId: { in: people }, startsOn: { lte: date }, endsOn: { gte: date } },
    });
    if (busy + seeing + away) throw new Problem('team_busy', 409);
    for (const { equipmentId, equipment } of needs) {
      const using = await tx.surgery.findMany({
        where: { ...others, ...during, procedure: { equipment: { some: { equipmentId } } } },
        select: { startsAt: true, endsAt: true },
      });
      // Two that follow each other can use one machine, so the most at any one moment counts.
      const most = Math.max(
        0,
        ...using.map(
          (one) => using.filter((two) => two.startsAt! <= one.startsAt! && two.endsAt! > one.startsAt!).length,
        ),
      );
      if (most >= equipment.count) throw new Problem('equipment_busy', 409, undefined, { equipment: equipment.nameEn });
    }
  }

  private async checkPeople(tx: Tx, surgeonId: number, team: SurgeryInput['team']): Promise<void> {
    if (!(await tx.user.count({ where: { id: surgeonId, isPractitioner: true, isActive: true } })))
      throw new Problem('check_fields', 422, { surgeonId: 'not_a_doctor' });
    const ids = team.map(({ userId }) => userId);
    if (ids.includes(surgeonId)) throw new Problem('check_fields', 422, { team: 'repeated' });
    if ((await tx.user.count({ where: { id: { in: ids }, isActive: true } })) !== ids.length)
      throw new Problem('check_fields', 422, { team: 'not_available' });
  }

  private async doneItems(tx: Tx, surgeryId: number): Promise<Set<string>> {
    const checks = await tx.safetyCheck.findMany({ where: { surgeryId }, select: { item: true } });
    return new Set(checks.map(({ item }) => item));
  }
  private isDone = (step: SafetyStep, done: Set<string>) => checklist[step].every((item) => done.has(item));

  private async hold(tx: Tx, id: number, version?: number): Promise<Surgery> {
    if (!(await lock(tx, 'surgeries', id))) throw notFound();
    const surgery = await tx.surgery.findUniqueOrThrow({ where: { id } });
    if (version !== undefined && surgery.version !== version) throw outdated();
    return surgery;
  }

  private async save(tx: Tx, id: number, data: Prisma.SurgeryUncheckedUpdateInput): Promise<void> {
    await tx.surgery.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
  }
}
