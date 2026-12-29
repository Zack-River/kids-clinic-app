import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { phone, searchable } from '../common/arabic.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { GuardianLink, GuardianUpdate, LinkUpdate } from './families.schemas.js';
import { idsByName, phoneStart } from './search.js';

@Injectable()
export class GuardiansService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async search(q: string) {
    const start = phoneStart(q, this.config.phoneCountry);
    const ids = start ? [] : await idsByName(this.database, 'guardians', q, 20);
    return this.database.guardian.findMany({
      where: { archivedAt: null, ...(start ? { phone: { startsWith: start } } : { id: { in: ids } }) },
      select: {
        id: true,
        fullName: true,
        phone: true,
        patients: { select: { patient: { select: { id: true, fullName: true } } } },
      },
      take: 20,
    });
  }

  /** Links a guardian to a patient, adding the person first when new. */
  async link(tx: Tx, actor: StaffActor, patientId: number, input: GuardianLink): Promise<number> {
    let guardianId = input.guardianId;
    if (input.person) {
      const data = { ...input.person, ...(await this.phones(tx, input.person)) };
      const person = await tx.guardian.create({ data: { ...data, searchName: searchable(data.fullName) } });
      await this.audit.record(tx, actor, { action: 'created', type: 'Guardian', id: person.id, after: data });
      guardianId = person.id;
    } else if (!(await tx.guardian.findUnique({ where: { id: guardianId } }))) {
      throw notFound();
    }

    const { relationship, canConsent } = input;
    await tx.patientGuardian.create({ data: { patientId, guardianId: guardianId!, relationship, canConsent } });
    const after = { guardianId, relationship, canConsent };
    await this.audit.record(tx, actor, { action: 'guardian_added', type: 'Patient', id: patientId, after });
    return guardianId!;
  }

  add(actor: StaffActor, patientId: number, input: GuardianLink) {
    return this.database.write(async (tx) => {
      if (!(await tx.patient.findUnique({ where: { id: patientId } }))) throw notFound();
      return { id: await this.link(tx, actor, patientId, input) };
    });
  }

  updateLink(actor: StaffActor, patientId: number, guardianId: number, { primary, ...input }: LinkUpdate) {
    return this.database.write(async (tx) => {
      const key = { patientId_guardianId: { patientId, guardianId } };
      const before = await tx.patientGuardian.findUnique({ where: key });
      if (!before) throw notFound();
      if (Object.keys(input).length) await tx.patientGuardian.update({ where: key, data: input });
      if (primary) await tx.patient.update({ where: { id: patientId }, data: { primaryGuardianId: guardianId } });
      const after = { ...input, ...(primary ? { primaryGuardianId: guardianId } : {}) };
      await this.audit.record(tx, actor, {
        action: 'guardian_changed',
        type: 'Patient',
        id: patientId,
        before: { ...before },
        after,
      });
    });
  }

  /** Undoes a wrong link. Once the person has agreed to something or booked, the link stays. */
  unlink(actor: StaffActor, patientId: number, guardianId: number) {
    return this.database.write(async (tx) => {
      const patient = await tx.patient.findUnique({ where: { id: patientId } });
      if (!patient) throw notFound();
      if (patient.primaryGuardianId === guardianId) throw new Problem('is_primary_guardian', 409);
      const used = { patientId, guardianId };
      const [consents, visits] = [
        await tx.consent.count({ where: used }),
        await tx.visit.count({ where: { patientId, requestedById: guardianId } }),
      ];
      if (consents + visits) throw new Problem('link_in_use', 409);
      await tx.patientGuardian.delete({ where: { patientId_guardianId: used } });
      await this.audit.record(tx, actor, {
        action: 'guardian_removed',
        type: 'Patient',
        id: patientId,
        after: { guardianId },
      });
    });
  }

  update(actor: StaffActor, id: number, { version, ...input }: GuardianUpdate) {
    return this.database.write(async (tx) => {
      const before = await tx.guardian.findUnique({ where: { id } });
      if (!before) throw notFound();
      const data = {
        ...input,
        ...(await this.phones(tx, input, id)),
        ...(input.fullName ? { searchName: searchable(input.fullName) } : {}),
      };
      const saved = await tx.guardian.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (!saved.count) throw outdated();
      await this.audit.record(tx, actor, { action: 'changed', type: 'Guardian', id, before, after: data });
      return { version: version + 1 };
    });
  }

  /** Stores phones one way, and points to the person who already has the first one. */
  private async phones(tx: Tx, input: { phone?: string; secondPhone?: string | null }, self?: number) {
    const result: { phone?: string; secondPhone?: string | null } = {};
    for (const key of ['phone', 'secondPhone'] as const) {
      const typed = input[key];
      if (typed === undefined) continue;
      const stored = typed ? phone(typed, this.config.phoneCountry) : null;
      if (typed && !stored) throw new Problem('check_fields', 422, { [key]: 'not_a_phone' });
      if (key === 'phone') result.phone = stored!;
      else result.secondPhone = stored;
    }
    if (result.phone) {
      const owner = await tx.guardian.findUnique({
        where: { phone: result.phone },
        select: { id: true, fullName: true },
      });
      if (owner && owner.id !== self) throw new Problem('phone_in_use', 409, { phone: 'in_use' }, { guardian: owner });
    }
    return result;
  }
}
