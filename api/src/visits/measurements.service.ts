import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';
import type { MeasurementInput } from './visits.schemas.js';

@Injectable()
export class MeasurementsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** The first save adds the row. Later ones correct it, and the log keeps the old values. */
  save(actor: StaffActor, visitId: number, { version, ...values }: MeasurementInput) {
    return this.database.write(async (tx) => {
      const visit = await tx.visit.findUnique({ where: { id: visitId }, include: { measurement: true } });
      if (!visit) throw notFound();
      if (!['CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED'].includes(visit.status)) throw new Problem('not_arrived', 409);

      const before = visit.measurement;
      if (!before) {
        const added = await tx.measurement.create({ data: { ...values, visitId, takenById: actor.id } });
        await this.audit.record(tx, actor, { action: 'measured', type: 'Visit', id: visitId, after: values });
        return { version: added.version };
      }
      const data = { ...values, takenById: actor.id, version: { increment: 1 } };
      const saved = await tx.measurement.updateMany({ where: { id: before.id, version: version ?? -1 }, data });
      if (!saved.count) throw outdated();
      await this.audit.record(tx, actor, { action: 'measured', type: 'Visit', id: visitId, before, after: values });
      return { version: before.version + 1 };
    });
  }

  ofVisit(visitId: number) {
    return this.database.measurement.findUnique({
      where: { visitId },
      include: { takenBy: { select: { name: true } } },
    });
  }

  ofPatient(patientId: number) {
    return this.database.measurement.findMany({
      where: { visit: { patientId } },
      orderBy: { takenAt: 'desc' },
      take: 100,
    });
  }
}
