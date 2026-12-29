import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { id, optionalText, text } from '../common/input.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService } from '../database/database.service.js';

export const AllergyInput = z.object({
  substance: text(150),
  /** One of these lets the prescription check recognise the allergy. */
  ingredientId: id.nullish(),
  familyId: id.nullish(),
  reaction: optionalText(255),
  severity: z.enum(['MILD', 'MODERATE', 'SEVERE', 'UNKNOWN']).default('UNKNOWN'),
});
export type AllergyInput = z.infer<typeof AllergyInput>;
export const Ending = z.object({ reason: text(255) });
export type Ending = z.infer<typeof Ending>;

@Injectable()
export class AllergiesService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list(patientId: number) {
    const patient = await this.database.patient.findUnique({
      where: { id: patientId },
      select: { allergiesReviewedAt: true },
    });
    if (!patient) throw notFound();
    const allergies = await this.database.allergy.findMany({
      where: { patientId },
      include: {
        ingredient: { select: { name: true } },
        family: { select: { name: true } },
        recordedBy: { select: { name: true } },
      },
      orderBy: [{ endedAt: 'asc' }, { id: 'desc' }],
    });
    return { reviewedAt: patient.allergiesReviewedAt, allergies };
  }

  add(actor: StaffActor, patientId: number, input: AllergyInput) {
    return this.database.write(async (tx) => {
      if (!(await tx.patient.count({ where: { id: patientId } }))) throw notFound();
      const allergy = await tx.allergy.create({ data: { ...input, patientId, recordedById: actor.id } });
      await tx.patient.update({ where: { id: patientId }, data: { allergiesReviewedAt: new Date() } });
      await this.audit.record(tx, actor, { action: 'allergy_added', type: 'Patient', id: patientId, after: input });
      return { id: allergy.id };
    });
  }

  end(actor: StaffActor, allergyId: number, { reason }: Ending) {
    return this.database.write(async (tx) => {
      const allergy = await tx.allergy.findUnique({ where: { id: allergyId } });
      if (!allergy) throw notFound();
      if (allergy.endedAt) throw new Problem('already_ended', 409);
      await tx.allergy.update({ where: { id: allergyId }, data: { endedAt: new Date(), endedReason: reason } });
      const after = { substance: allergy.substance, reason };
      await this.audit.record(tx, actor, { action: 'allergy_ended', type: 'Patient', id: allergy.patientId, after });
    });
  }

  /** The family was asked again. With an empty list this means "none known". */
  review(actor: StaffActor, patientId: number) {
    return this.database.write(async (tx) => {
      const saved = await tx.patient.updateMany({
        where: { id: patientId },
        data: { allergiesReviewedAt: new Date() },
      });
      if (!saved.count) throw notFound();
      await this.audit.record(tx, actor, { action: 'allergies_reviewed', type: 'Patient', id: patientId });
    });
  }

  async choices() {
    const [families, ingredients] = await Promise.all([
      this.database.drugFamily.findMany({ orderBy: { name: 'asc' } }),
      this.database.ingredient.findMany({ select: { id: true, name: true, familyId: true }, orderBy: { name: 'asc' } }),
    ]);
    return { families, ingredients };
  }
}
