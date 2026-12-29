import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { latinDigits, searchable } from '../common/arabic.js';
import { isoDay, localDay } from '../common/clock.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import { RedisService } from '../database/redis.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { VisitStatus } from '../generated/prisma/enums.js';
import { SettingsService } from '../settings/settings.service.js';
import type { Archive, PatientInput, PatientSearch, PatientUpdate, HealthUpdate } from './families.schemas.js';
import { GuardiansService } from './guardians.service.js';
import { idsByName, phoneStart } from './search.js';

const contact = { select: { id: true, fullName: true, phone: true } } as const;
const summary = {
  id: true,
  fullName: true,
  birthDate: true,
  sex: true,
  archivedAt: true,
  primaryGuardian: { select: { relationship: true, guardian: contact } },
} as const satisfies Prisma.PatientSelect;

@Injectable()
export class PatientsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly redis: RedisService,
    private readonly audit: AuditService,
    private readonly guardians: GuardiansService,
    private readonly settings: SettingsService,
  ) {}

  async search({ q, archived, before, size }: PatientSearch) {
    const ids = q ? await this.idsMatching(q) : undefined;
    return this.database.patient.findMany({
      where: { id: { in: ids, lt: before }, archivedAt: archived === 'true' ? { not: null } : null },
      select: summary,
      orderBy: { id: 'desc' },
      take: size,
    });
  }

  /** Finds a file number, a phone, a patient's name or a guardian's name. */
  private async idsMatching(q: string): Promise<number[]> {
    const typed = latinDigits(q);
    const phone = phoneStart(q, this.config.phoneCountry);
    const byPhone = async (column: 'phone' | 'secondPhone') =>
      phone
        ? this.database.guardian.findMany({
            where: { [column]: { startsWith: phone } },
            select: { id: true },
            take: 200,
          })
        : [];

    // Each lookup has its own index. One condition over both tables would read every family.
    const [byName, guardianIds, first, second] = await Promise.all([
      idsByName(this.database, 'patients', q),
      idsByName(this.database, 'guardians', q),
      byPhone('phone'),
      byPhone('secondPhone'),
    ]);
    const guardians = [...guardianIds, ...first.map(({ id }) => id), ...second.map(({ id }) => id)];
    const linked = guardians.length
      ? await this.database.patientGuardian.findMany({
          where: { guardianId: { in: guardians } },
          select: { patientId: true },
          take: 200,
        })
      : [];
    const number = /^\d{1,9}$/.test(typed) ? [Number(typed)] : [];
    return [...new Set([...number, ...byName, ...linked.map(({ patientId }) => patientId)])];
  }

  async create(actor: StaffActor, input: PatientInput) {
    const { guardian, evenIfRegistered, ...fields } = input;
    await this.checkBirthDate(fields.birthDate);
    if (!evenIfRegistered) await this.warnIfRegistered(fields.fullName, fields.birthDate);

    return this.database.write(async (tx) => {
      const patient = await tx.patient.create({ data: { ...fields, searchName: searchable(fields.fullName) } });
      await this.audit.record(tx, actor, { action: 'created', type: 'Patient', id: patient.id, after: fields });
      const guardianId = await this.guardians.link(tx, actor, patient.id, guardian);
      await tx.patient.update({ where: { id: patient.id }, data: { primaryGuardianId: guardianId } });
      return { id: patient.id };
    });
  }

  /** Medical background is left out for anyone who may not see it. */
  async open(actor: StaffActor, id: number) {
    const patient = await this.database.patient.findUnique({
      where: { id },
      include: {
        guardians: { include: { guardian: true }, orderBy: { guardianId: 'asc' } },
      },
    });
    if (!patient) throw notFound();
    // One line per sitting is enough to know who looked.
    if ((await this.redis.set(`opened:${actor.id}:${id}`, 1, 'EX', 600, 'NX')) === 'OK') {
      await this.audit.record(this.database, actor, { action: 'opened', type: 'Patient', id });
    }

    const { searchName: _, chronicConditions, currentMedicines, allergiesReviewedAt, guardians, ...rest } = patient;
    return {
      ...rest,
      guardians: guardians.map(({ guardian, relationship, canConsent }) => ({
        id: guardian.id,
        fullName: guardian.fullName,
        phone: guardian.phone,
        secondPhone: guardian.secondPhone,
        address: guardian.address,
        version: guardian.version,
        relationship,
        canConsent,
        primary: guardian.id === patient.primaryGuardianId,
      })),
      health: actor.can.has('allergy') ? { chronicConditions, currentMedicines, allergiesReviewedAt } : undefined,
    };
  }

  async update(actor: StaffActor, id: number, { version, ...input }: PatientUpdate) {
    if (input.birthDate) await this.checkBirthDate(input.birthDate);
    const data = { ...input, ...(input.fullName ? { searchName: searchable(input.fullName) } : {}) };
    return this.database.write((tx) => this.save(tx, actor, id, version, data, 'changed'));
  }

  async updateHealth(actor: StaffActor, id: number, { version, ...input }: HealthUpdate) {
    return this.database.write((tx) => this.save(tx, actor, id, version, input, 'health_changed'));
  }

  async archive(actor: StaffActor, id: number, { archived, version }: Archive) {
    return this.database.write(async (tx) => {
      const open: VisitStatus[] = ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'];
      if (archived && (await tx.visit.count({ where: { patientId: id, status: { in: open } } }))) {
        throw new Problem('has_open_visits', 409);
      }
      if (archived && (await tx.admission.count({ where: { openPatientId: id } })))
        throw new Problem('has_open_stay', 409);
      const data = { archivedAt: archived ? new Date() : null };
      return this.save(tx, actor, id, version, data, archived ? 'archived' : 'restored');
    });
  }

  /** Saves only over the version the person was looking at. */
  private async save(
    tx: Tx,
    actor: StaffActor,
    id: number,
    version: number,
    data: Prisma.PatientUncheckedUpdateManyInput,
    action: string,
  ) {
    const before = await tx.patient.findUnique({ where: { id } });
    if (!before) throw notFound();
    const saved = await tx.patient.updateMany({ where: { id, version }, data: { ...data, version: { increment: 1 } } });
    if (!saved.count) throw outdated();
    await this.audit.record(tx, actor, { action, type: 'Patient', id, before, after: data });
    return { version: version + 1 };
  }

  private async checkBirthDate(date: Date): Promise<void> {
    const today = localDay(new Date(), this.config.timezone);
    const born = isoDay(date);
    if (born > today) throw new Problem('check_fields', 422, { birthDate: 'in_the_future' });
    const oldest = (await this.settings.read()).patients === 'CHILDREN' ? 21 : 125;
    if (Number(today.slice(0, 4)) - Number(born.slice(0, 4)) > oldest) {
      throw new Problem('check_fields', 422, { birthDate: 'too_old' });
    }
  }

  /** Same birthday and same first name: probably the same patient. */
  private async warnIfRegistered(fullName: string, birthDate: Date): Promise<void> {
    const [first] = searchable(fullName).split(' ');
    const matches = await this.database.patient.findMany({
      where: { birthDate, OR: [{ searchName: first }, { searchName: { startsWith: `${first} ` } }] },
      select: summary,
      take: 5,
    });
    if (matches.length) throw new Problem('maybe_registered', 409, undefined, { matches });
  }
}
