import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { day, optionalText, text, version } from '../common/input.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';

export const NoteInput = z.object({
  symptoms: optionalText(5000),
  examination: optionalText(5000),
  plan: optionalText(5000),
  followUpOn: day.nullish(),
  /** In order: the first is the main one. */
  diagnoses: z
    .array(z.object({ label: text(255), icdCode: z.string().trim().max(12).nullish() }))
    .max(10)
    .refine((list) => new Set(list.map(({ label }) => label.toLowerCase())).size === list.length, 'repeated')
    .default([]),
  version: version.optional(),
});
export type NoteInput = z.infer<typeof NoteInput>;
/** Sent in the body, because an address ends up in logs. */
export const SymptomText = z.object({ symptoms: text(5000) });
export type SymptomText = z.infer<typeof SymptomText>;
export const Signing = z.object({ version });
export type Signing = z.infer<typeof Signing>;
export const Addendum = z.object({ note: text(5000) });
export type Addendum = z.infer<typeof Addendum>;

const full = {
  doctor: { select: { id: true, name: true, title: true } },
  diagnoses: { select: { position: true, label: true, icdCode: true }, orderBy: { position: 'asc' } },
  addenda: {
    select: { id: true, note: true, createdAt: true, author: { select: { name: true } } },
    orderBy: { id: 'asc' },
  },
} as const;

@Injectable()
export class ConsultationsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async ofVisit(visitId: number) {
    return (await this.database.consultation.findUnique({ where: { visitId }, include: full })) ?? {};
  }

  history(patientId: number) {
    return this.database.consultation.findMany({
      where: { visit: { patientId } },
      include: { ...full, visit: { select: { id: true, startsAt: true, type: true } } },
      orderBy: { id: 'desc' },
      take: 50,
    });
  }

  save(actor: StaffActor, visitId: number, { version, diagnoses, ...fields }: NoteInput) {
    return this.database.write(async (tx) => {
      await lock(tx, 'visits', visitId);
      const visit = await tx.visit.findUnique({ where: { id: visitId }, include: { consultation: { include: full } } });
      if (!visit) throw notFound();
      if (visit.status !== 'WITH_DOCTOR' && visit.status !== 'COMPLETED') throw new Problem('not_with_doctor', 409);

      const before = visit.consultation;
      if (before) {
        this.checkOpen(actor, before);
        const data = { ...fields, version: { increment: 1 } };
        const saved = await tx.consultation.updateMany({ where: { id: before.id, version: version ?? -1 }, data });
        if (!saved.count) throw outdated();
        await tx.diagnosis.deleteMany({ where: { consultationId: before.id } });
      }
      const id = before?.id ?? (await tx.consultation.create({ data: { ...fields, visitId, doctorId: actor.id } })).id;
      const list = diagnoses.map((diagnosis, index) => ({ ...diagnosis, consultationId: id, position: index + 1 }));
      await tx.diagnosis.createMany({ data: list });
      await this.audit.record(tx, actor, {
        action: before ? 'changed' : 'created',
        type: 'Consultation',
        id,
        before: before ? { ...before, diagnoses: before.diagnoses.map(({ label }) => label) } : undefined,
        after: { ...fields, diagnoses: diagnoses.map(({ label }) => label) },
      });
      return { id, version: before ? before.version + 1 : 0 };
    });
  }

  /** Closes the note for good. */
  sign(actor: StaffActor, id: number, { version }: Signing) {
    return this.database.write(async (tx) => {
      const note = await this.find(tx, id);
      this.checkOpen(actor, note);
      if (!note.diagnoses.length) throw new Problem('needs_diagnosis');
      const data = { signedAt: new Date(), version: { increment: 1 } };
      const saved = await tx.consultation.updateMany({ where: { id, version, signedAt: null }, data });
      if (!saved.count) throw outdated();
      await this.audit.record(tx, actor, { action: 'signed', type: 'Consultation', id });
    });
  }

  add(actor: StaffActor, id: number, { note }: Addendum) {
    return this.database.write(async (tx) => {
      const consultation = await this.find(tx, id);
      if (!consultation.signedAt) throw new Problem('not_signed', 409);
      const added = await tx.consultationAddendum.create({ data: { consultationId: id, authorId: actor.id, note } });
      await this.audit.record(tx, actor, { action: 'note_added', type: 'Consultation', id, after: { note } });
      return { id: added.id };
    });
  }

  private checkOpen(actor: StaffActor, note: { doctorId: number; signedAt: Date | null }): void {
    if (note.signedAt) throw new Problem('already_signed', 409);
    if (note.doctorId !== actor.id) throw forbidden('other_doctor');
  }

  private async find(tx: Tx, id: number) {
    const note = await tx.consultation.findUnique({ where: { id }, include: full });
    if (!note) throw notFound();
    return note;
  }
}
