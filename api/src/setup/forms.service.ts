import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import type { Permission } from '../auth/permissions.js';
import { forbidden, notFound, Problem } from '../common/problem.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { FormPlace } from '../generated/prisma/enums.js';
import type { Answers, FieldInput, FieldUpdate } from './setup.schemas.js';

const shown = {
  options: { where: { isActive: true }, select: { id: true, nameAr: true, nameEn: true }, orderBy: { id: 'asc' } },
} as const satisfies Prisma.CustomFieldInclude;
type Field = Prisma.CustomFieldGetPayload<{ include: typeof shown }>;
type Value = Answers['answers'][string];
const limitOf = (limit: Prisma.Decimal | null) => (limit === null ? null : Number(limit));

/** Who may read and who may fill in each form. One permission of the second list is enough. */
const doors: Record<FormPlace, { read: Permission; write: Permission[]; key: keyof Prisma.CustomAnswerWhereInput }> = {
  PATIENT: { read: 'family.read', write: ['family.write', 'allergy'], key: 'patientId' },
  VISIT: { read: 'visit.read', write: ['visit.write', 'measure'], key: 'visitId' },
  ADMISSION: { read: 'bed.read', write: ['admit', 'ward'], key: 'admissionId' },
  SURGERY: { read: 'surgery.read', write: ['surgery.plan', 'surgery.team'], key: 'surgeryId' },
};

/** Questions that the place adds itself, and their answers. */
@Injectable()
export class FormsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  fields() {
    return this.database.customField.findMany({
      include: shown,
      orderBy: [{ place: 'asc' }, { position: 'asc' }, { id: 'asc' }],
    });
  }

  addField(actor: StaffActor, { options, ...data }: FieldInput) {
    return this.database.write(async (tx) => {
      this.checkField(data, options.length);
      const { id } = await tx.customField.create({
        data: { ...data, options: { create: options.map(({ nameAr, nameEn }) => ({ nameAr, nameEn })) } },
      });
      await this.audit.record(tx, actor, { action: 'created', type: 'CustomField', id, after: { ...data, options } });
      return { id };
    });
  }

  /** The kind of a question never changes, and an option that was once chosen is only hidden. */
  changeField(actor: StaffActor, id: number, { options, ...data }: FieldUpdate): Promise<void> {
    return this.database.write(async (tx) => {
      const before = await tx.customField.findUnique({ where: { id }, include: { options: true } });
      if (!before) throw notFound();
      this.checkField(
        { ...before, minimum: limitOf(before.minimum), maximum: limitOf(before.maximum), ...data },
        options ? options.length : before.options.length,
      );
      await tx.customField.update({ where: { id }, data });
      if (options) {
        const kept = new Set(options.flatMap((one) => (one.id ? [one.id] : [])));
        await tx.customOption.updateMany({
          where: { fieldId: id, id: { notIn: [...kept] } },
          data: { isActive: false },
        });
        for (const { id: optionId, nameAr, nameEn } of options) {
          const values = { nameAr, nameEn, isActive: true };
          if (optionId) await tx.customOption.updateMany({ where: { id: optionId, fieldId: id }, data: values });
          else
            await tx.customOption.upsert({
              where: { fieldId_nameEn: { fieldId: id, nameEn } },
              create: { ...values, fieldId: id },
              update: values,
            });
        }
      }
      const after = { ...data, ...(options && { options }) };
      await this.audit.record(tx, actor, { action: 'changed', type: 'CustomField', id, before, after });
    });
  }

  /** The questions for one patient, visit, stay or surgery, with what is known so far. */
  async read(actor: StaffActor, place: FormPlace, id: number) {
    const { fields, key } = await this.open(this.database, actor, place, id);
    const answers = await this.database.customAnswer.findMany({
      where: { [key]: id },
      select: { fieldId: true, value: true },
    });
    const known = new Map(answers.map(({ fieldId, value }) => [fieldId, value]));
    return fields.map((field) => ({
      ...field,
      minimum: limitOf(field.minimum),
      maximum: limitOf(field.maximum),
      value: known.has(field.id) ? this.typed(field, known.get(field.id)!) : null,
    }));
  }

  async save(actor: StaffActor, place: FormPlace, id: number, { answers }: Answers): Promise<void> {
    if (!doors[place].write.some((one) => actor.can.has(one))) throw forbidden();
    await this.database.write(async (tx) => {
      const { fields, key } = await this.open(tx, actor, place, id);
      const byId = new Map(fields.map((field) => [String(field.id), field]));
      const wrong: Record<string, string> = {};
      const texts = new Map<Field, string | null>();
      for (const [fieldId, value] of Object.entries(answers)) {
        const field = byId.get(fieldId);
        if (!field) throw new Problem('not_asked', 422);
        const [text, problem] = this.text(field, value);
        if (problem) wrong[`answers.${fieldId}`] = problem;
        else texts.set(field, text);
      }
      if (Object.keys(wrong).length) throw new Problem('check_fields', 422, wrong);

      const old = await tx.customAnswer.findMany({ where: { [key]: id } });
      const oldOf = new Map(old.map((row) => [row.fieldId, row]));
      const [before, after]: Record<string, string | null>[] = [{}, {}];
      for (const [field, value] of texts) {
        const row = oldOf.get(field.id);
        if ((row?.value ?? null) === value) continue;
        before[field.nameEn] = row?.value ?? null;
        after[field.nameEn] = value;
        const saved = { value: value!, savedById: actor.id, savedAt: new Date() };
        if (value === null) await tx.customAnswer.delete({ where: { id: row!.id } });
        else if (row) await tx.customAnswer.update({ where: { id: row.id }, data: saved });
        else await tx.customAnswer.create({ data: { ...saved, fieldId: field.id, [key]: id } });
      }
      const type = place[0] + place.slice(1).toLowerCase();
      if (Object.keys(after).length)
        await this.audit.record(tx, actor, { action: 'form_saved', type, id, before, after });
    });
  }

  private async open(tx: Tx, actor: StaffActor, place: FormPlace, id: number) {
    const { read, key } = doors[place];
    if (!actor.can.has(read)) throw forbidden();
    const departmentId = await this.departmentOf(tx, place, id);
    const fields = await tx.customField.findMany({
      where: {
        place,
        isActive: true,
        ...(place !== 'PATIENT' && { OR: [{ departmentId: null }, { departmentId }] }),
        ...(!actor.can.has('allergy') && { isMedical: false }),
      },
      include: shown,
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
    });
    return { fields, key };
  }

  private async departmentOf(tx: Tx, place: FormPlace, id: number): Promise<number | null> {
    const where = { id };
    if (place === 'PATIENT') {
      if (!(await tx.patient.count({ where }))) throw notFound();
      return null;
    }
    const found =
      place === 'VISIT'
        ? await tx.visit.findUnique({ where, select: { departmentId: true } })
        : place === 'ADMISSION'
          ? await tx.admission.findUnique({ where, select: { departmentId: true } })
          : (await tx.surgery.findUnique({ where, select: { procedure: { select: { departmentId: true } } } }))
              ?.procedure;
    if (!found) throw notFound();
    return found.departmentId;
  }

  private checkField(
    { kind, minimum, maximum }: { kind: string; minimum?: number | null; maximum?: number | null },
    options: number,
  ): void {
    if (kind.startsWith('CHOICE') && options < 2)
      throw new Problem('check_fields', 422, { options: 'too_few_options' });
    if (minimum != null && maximum != null && minimum > maximum)
      throw new Problem('check_fields', 422, { maximum: 'ends_before_start' });
  }

  /** What is written down, or why the answer cannot be taken. */
  private text(field: Field, value: Value): [string | null, string?] {
    const isEmpty = value === null || value === '' || (Array.isArray(value) && !value.length);
    if (isEmpty) return field.isRequired ? [null, 'needed'] : [null];
    const options = new Set(field.options.map(({ id }) => id));
    switch (field.kind) {
      case 'NUMBER': {
        if (typeof value !== 'number' || !Number.isFinite(value)) return [null, 'invalid_type'];
        if (field.minimum !== null && value < Number(field.minimum)) return [null, 'too_small'];
        if (field.maximum !== null && value > Number(field.maximum)) return [null, 'too_big'];
        return [String(value)];
      }
      case 'YES_NO':
        return typeof value === 'boolean' ? [String(value)] : [null, 'invalid_type'];
      case 'DATE': {
        const isDay =
          typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
        return isDay ? [value] : [null, 'invalid_format'];
      }
      case 'CHOICE':
        return options.has(Number(value)) ? [String(Number(value))] : [null, 'invalid_value'];
      case 'CHOICES': {
        const chosen = Array.isArray(value) ? [...new Set(value)] : [];
        return chosen.length && chosen.every((one) => options.has(one)) ? [chosen.join(',')] : [null, 'invalid_value'];
      }
      default:
        return typeof value === 'string' ? [value.trim()] : [null, 'invalid_type'];
    }
  }

  private typed({ kind }: Field, value: string): Value {
    if (kind === 'NUMBER' || kind === 'CHOICE') return Number(value);
    if (kind === 'YES_NO') return value === 'true';
    return kind === 'CHOICES' ? value.split(',').map(Number) : value;
  }
}
