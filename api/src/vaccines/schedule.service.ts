import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { isoDay } from '../common/clock.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { Approval, ScheduleInput, VaccineInput } from './vaccines.schemas.js';

/** Which vaccines exist and when each dose is due. */
@Injectable()
export class VaccineScheduleService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  list() {
    return this.database.vaccine.findMany({
      include: {
        schedule: {
          include: { approvedBy: { select: { name: true } } },
          orderBy: [{ validFrom: 'desc' }, { doseNumber: 'asc' }],
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  /** For each vaccine, the newest approved version already in force. */
  async current(tx: Tx, today: string) {
    const rows = await tx.vaccineSchedule.findMany({
      where: { approvedAt: { not: null }, validFrom: { lte: new Date(today) }, vaccine: { isActive: true } },
      include: { vaccine: { select: { name: true, isLive: true } } },
      orderBy: [{ vaccineId: 'asc' }, { doseNumber: 'asc' }],
    });
    const newest = new Map<number, number>();
    for (const { vaccineId, validFrom } of rows) {
      newest.set(vaccineId, Math.max(newest.get(vaccineId) ?? 0, validFrom.getTime()));
    }
    return rows.filter(({ vaccineId, validFrom }) => validFrom.getTime() === newest.get(vaccineId));
  }

  addVaccine(actor: StaffActor, input: VaccineInput) {
    return this.database.write(async (tx) => {
      const vaccine = await tx.vaccine.create({ data: input });
      await this.audit.record(tx, actor, { action: 'created', type: 'Vaccine', id: vaccine.id, after: input });
      return { id: vaccine.id };
    });
  }

  /** Writes one version. An approved one is closed: add a version with a later date instead. */
  saveSchedule(actor: StaffActor, vaccineId: number, { validFrom, source, doses }: ScheduleInput) {
    return this.database.write(async (tx) => {
      if (!(await tx.vaccine.count({ where: { id: vaccineId } }))) throw notFound();
      const version = { vaccineId, validFrom };
      if (await tx.vaccineSchedule.count({ where: { ...version, approvedAt: { not: null } } })) {
        throw new Problem('already_approved', 409);
      }
      await tx.vaccineSchedule.deleteMany({ where: version });
      await tx.vaccineSchedule.createMany({
        data: doses.map((dose, index) => ({ ...dose, ...version, source, doseNumber: index + 1 })),
      });
      const after = { validFrom: isoDay(validFrom), source, doses };
      await this.audit.record(tx, actor, { action: 'schedule_written', type: 'Vaccine', id: vaccineId, after });
    });
  }

  approve(actor: StaffActor, vaccineId: number, { validFrom }: Approval) {
    return this.database.write(async (tx) => {
      const saved = await tx.vaccineSchedule.updateMany({
        where: { vaccineId, validFrom, approvedAt: null },
        data: { approvedAt: new Date(), approvedById: actor.id },
      });
      if (!saved.count) throw notFound();
      await this.audit.record(tx, actor, {
        action: 'schedule_approved',
        type: 'Vaccine',
        id: vaccineId,
        after: { validFrom: isoDay(validFrom) },
      });
    });
  }
}
