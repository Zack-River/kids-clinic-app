import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { daysBetween, localDay, momentAt } from '../common/clock.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { MedicineForm } from '../generated/prisma/enums.js';
import { SettingsService } from '../settings/settings.service.js';
import { checkItems, type Finding, type KnownAllergy, measurable } from './dose-check.js';
import { checkPairs, possibleKeys } from './pair-check.js';
import type { Cancel, Dispense, ItemInput, PrescriptionInput } from './prescriptions.schemas.js';
import { forCheck, takenBy, withIngredients } from './taken.js';

const units: Record<MedicineForm, string> = {
  SYRUP: 'ml',
  DROPS: 'ml',
  TABLET: 'tablet',
  SUPPOSITORY: 'suppository',
  INJECTION: 'ml',
  INHALER: 'puff',
  CREAM: 'application',
  OTHER: '',
};
/** An older weight says too little about a growing patient. */
const weightLastsDays = 30;

const withItems = {
  items: { include: { medicine: { select: { form: true, strengthLabel: true } } }, orderBy: { position: 'asc' } },
  doctor: { select: { id: true, name: true, title: true, licenseNumber: true } },
} as const;

/** Refuses what no reason can allow. */
export function refuseStopped(findings: Finding[]): void {
  const stopped = findings.filter(({ level }) => level === 'stop');
  if (!stopped.length) return;
  const isAllergy = stopped.some(({ code }) => code === 'allergy');
  throw new Problem(isAllergy ? 'allergy_stop' : 'together_stop', 422, undefined, { findings: stopped });
}

@Injectable()
export class PrescriptionsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** The same check the save uses, for the screen to show while writing. */
  async check(consultationId: number, items: ItemInput[]) {
    const { weightKg, findings } = await this.examine(this.database, consultationId, items);
    return { weightKg, findings };
  }

  ofConsultation(consultationId: number) {
    return this.database.prescription.findMany({
      where: { consultationId },
      include: withItems,
      orderBy: { id: 'desc' },
    });
  }

  create(actor: StaffActor, consultationId: number, input: PrescriptionInput) {
    return this.database.write(async (tx) => {
      const facts = await this.examine(tx, consultationId, input.items);
      const { note, patient, medicines, findings, weightKg } = facts;
      if (note.doctorId !== actor.id) throw forbidden('other_doctor');
      if (!patient.allergiesReviewedAt) throw new Problem('allergies_not_reviewed', 409);
      if (patient.allergies.length && !input.allergiesConfirmed) {
        throw new Problem('confirm_allergies', 409, undefined, {
          allergies: patient.allergies.map(({ substance }) => substance),
        });
      }
      this.refuseUnsafe(input.items, medicines, findings);

      const prescription = await tx.prescription.create({
        data: {
          consultationId,
          doctorId: actor.id,
          weightKg,
          note: input.note,
          verifyCode: randomUUID(),
          allergiesCheckedAt: new Date(),
          items: {
            create: input.items.map(({ medicineName, doseText, ...item }, index) => {
              const medicine = item.medicineId ? medicines.get(item.medicineId)! : undefined;
              return {
                ...item,
                position: index + 1,
                medicineName: medicine ? `${medicine.name} ${medicine.strengthLabel}` : medicineName!,
                doseText: medicine ? `${item.amountPerDose} ${units[medicine.form]}`.trim() : doseText!,
              };
            }),
          },
        },
        include: withItems,
      });
      const after = { items: prescription.items.map(({ medicineName, doseText }) => `${medicineName}: ${doseText}`) };
      await this.audit.record(tx, actor, { action: 'created', type: 'Prescription', id: prescription.id, after });
      const passed = findings.filter(({ level }) => level === 'warn');
      if (passed.length) {
        const reasons = [...new Set(passed.map(({ item }) => input.items[item].overrideReason))];
        await this.audit.record(tx, actor, {
          action: 'warning_passed',
          type: 'Prescription',
          id: prescription.id,
          after: { warnings: passed, reasons },
        });
      }
      return { id: prescription.id, findings };
    });
  }

  async one(id: number) {
    const prescription = await this.database.prescription.findUnique({ where: { id }, include: withItems });
    if (!prescription) throw notFound();
    return prescription;
  }

  /** Everything the printed page shows, with the code a pharmacist scans. */
  async print(id: number) {
    const prescription = await this.database.prescription.findUnique({
      where: { id },
      include: {
        ...withItems,
        consultation: {
          select: {
            diagnoses: { select: { label: true }, orderBy: { position: 'asc' } },
            visit: { select: { patient: { select: { id: true, fullName: true, birthDate: true } } } },
          },
        },
      },
    });
    if (!prescription) throw notFound();
    const link = `${this.config.publicUrl}/verify/${prescription.verifyCode}`;
    return {
      ...prescription,
      clinic: await this.settings.read(),
      link,
      picture: await QRCode.toDataURL(link, { margin: 1 }),
    };
  }

  /** For whoever holds the paper. No name, age or medicine is shown. */
  async verify(code: string) {
    const prescription = await this.database.prescription.findUnique({
      where: { verifyCode: code },
      include: { doctor: { select: { name: true, title: true } }, _count: { select: { items: true } } },
    });
    if (!prescription) throw notFound();
    const { cancelledAt, dispensedAt, createdAt, doctor, _count } = prescription;
    return {
      state: cancelledAt ? 'cancelled' : dispensedAt ? 'dispensed' : 'valid',
      number: prescription.id,
      writtenOn: localDay(createdAt, this.config.timezone),
      doctor: [doctor.title, doctor.name].filter(Boolean).join(' '),
      medicines: _count.items,
      clinic: (await this.settings.read()).clinic_name,
    };
  }

  dispense(actor: StaffActor, id: number, { version }: Dispense) {
    return this.finish(actor, id, version, { dispensedAt: new Date() }, 'dispensed');
  }

  cancel(actor: StaffActor, id: number, { reason, version }: Cancel) {
    return this.finish(actor, id, version, { cancelledAt: new Date(), cancelReason: reason }, 'cancelled');
  }

  /** A doctor's own share of prescriptions with an antibiotic, month by month. */
  async antibioticRate(actor: StaffActor, months = 6) {
    const zone = this.config.timezone;
    const [year, month] = localDay(new Date(), zone).split('-').map(Number);
    const first = (back: number) => new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 10);
    const starts = Array.from({ length: months }, (_, index) => first(months - 1 - index));
    const rows = await this.database.prescription.findMany({
      where: { doctorId: actor.id, cancelledAt: null, createdAt: { gte: momentAt(starts[0], 0, zone) } },
      select: {
        createdAt: true,
        items: {
          where: { medicine: { ingredients: { some: { ingredient: { isAntibiotic: true } } } } },
          select: { id: true },
          take: 1,
        },
      },
    });
    return starts.map((start) => {
      const own = rows.filter(({ createdAt }) => localDay(createdAt, zone).slice(0, 7) === start.slice(0, 7));
      return {
        month: start.slice(0, 7),
        prescriptions: own.length,
        withAntibiotic: own.filter(({ items }) => items.length).length,
      };
    });
  }

  /** Template lines with amounts worked out for this patient, and checked like any others. */
  async fill(actor: StaffActor, consultationId: number, templateId: number) {
    const template = await this.database.prescriptionTemplate.findFirst({
      where: { id: templateId, doctorId: actor.id },
      include: { items: { orderBy: { position: 'asc' } } },
    });
    if (!template) throw notFound();
    const { weightKg } = await this.examine(this.database, consultationId, []);
    if (!weightKg && template.items.some(({ amountPerKg }) => amountPerKg)) throw new Problem('no_weight', 409);
    const items = template.items.map(
      ({ medicineId, amountPerDose, amountPerKg, timesPerDay, durationDays, instructions }) => ({
        medicineId,
        amountPerDose: amountPerKg ? measurable(Number(amountPerKg) * weightKg!) : Number(amountPerDose),
        timesPerDay,
        durationDays,
        instructions,
        antibioticReason: null,
        overrideReason: null,
      }),
    );
    const { findings } = await this.examine(this.database, consultationId, items);
    return { note: template.note, items, weightKg, findings };
  }

  private refuseUnsafe(
    items: ItemInput[],
    medicines: Map<number, { isAntibiotic: boolean }>,
    findings: Finding[],
  ): void {
    refuseStopped(findings);

    const fields: Record<string, string> = {};
    for (const [index, item] of items.entries()) {
      if (item.medicineId && medicines.get(item.medicineId)!.isAntibiotic && !item.antibioticReason) {
        fields[`items.${index}.antibioticReason`] = 'needed';
      }
      if (!item.overrideReason && findings.some((finding) => finding.item === index && finding.level === 'warn')) {
        fields[`items.${index}.overrideReason`] = 'needed';
      }
    }
    if (Object.keys(fields).length) throw new Problem('check_fields', 422, fields, { findings });
  }

  /** Gathers what the check needs to know about the patient and the medicines. */
  private async examine(tx: Tx, consultationId: number, items: ItemInput[]) {
    const note = await tx.consultation.findUnique({
      where: { id: consultationId },
      include: {
        visit: { include: { measurement: true, patient: { include: { allergies: { where: { endedAt: null } } } } } },
      },
    });
    if (!note) throw notFound();
    const { patient, measurement, startsAt } = note.visit;
    const weightKg = measurement?.weightKg
      ? Number(measurement.weightKg)
      : await this.lastWeight(tx, patient.id, startsAt);
    return {
      note,
      patient,
      weightKg,
      ...(await this.examinePatient(tx, {
        patient,
        weightKg,
        at: startsAt,
        items: items.map((item) => ({ ...item, days: item.durationDays })),
      })),
    };
  }

  /** The same facts and the same check, for a visit at the clinic or an order on a ward. */
  async examinePatient(
    tx: Tx,
    facts: {
      patient: { id: number; birthDate: Date; allergies: KnownAllergy[] };
      weightKg: number | null;
      at: Date;
      items: { medicineId?: number; amountPerDose?: number; timesPerDay: number; days: number }[];
    },
  ) {
    const { patient, weightKg, at, items } = facts;
    const ids = [...new Set(items.flatMap(({ medicineId }) => medicineId ?? []))];
    const found = await tx.medicine.findMany({
      where: { id: { in: ids }, isActive: true },
      include: withIngredients,
    });
    const medicines = new Map(
      found.map((medicine) => {
        const { id, name, form, strengthLabel, ingredients } = medicine;
        const isAntibiotic = ingredients.some(({ ingredient }) => ingredient.isAntibiotic);
        return [id, { name, form, strengthLabel, isAntibiotic, checked: forCheck(medicine) }] as const;
      }),
    );
    const missing = items.findIndex(({ medicineId }) => medicineId && !medicines.has(medicineId));
    if (missing >= 0) throw new Problem('check_fields', 422, { [`items.${missing}.medicineId`]: 'not_available' });

    const ingredientIds = [...medicines.values()].flatMap(({ checked }) => checked.ingredients.map(({ id }) => id));
    const rules = await tx.doseRule.findMany({
      where: { ingredientId: { in: ingredientIds }, approvedAt: { not: null } },
    });
    const lines = items.map((item) => ({
      ...item,
      medicine: item.medicineId ? medicines.get(item.medicineId)!.checked : undefined,
    }));
    const taken = ids.length ? await takenBy(tx, patient.id, this.config.timezone) : [];
    // What is taken at the same time counts too, so one ingredient from two doctors is one daily dose.
    const longest = Math.max(0, ...items.map(({ days }) => days));
    const together = taken.filter(({ from, to }) => to > 0 && from < longest);
    const doses = checkItems({
      items: [...lines, ...together],
      weightKg,
      ageDays: daysBetween(patient.birthDate, new Date(localDay(at, this.config.timezone))),
      rules: rules.map((rule) => ({
        ...rule,
        minMgKgDay: Number(rule.minMgKgDay),
        maxMgKgDay: Number(rule.maxMgKgDay),
        maxMgDay: Number(rule.maxMgDay),
      })),
      allergies: patient.allergies,
    }).filter(({ item }) => item < items.length);

    const keys = possibleKeys(
      lines.flatMap(({ medicine }) => medicine ?? []),
      taken.map(({ medicine }) => medicine),
    );
    const pairs = keys.length
      ? await tx.medicinePair.findMany({ where: { pairKey: { in: keys }, approvedAt: { not: null } } })
      : [];
    const pairFindings = checkPairs({
      items: lines,
      taken,
      rules: pairs.map(({ pairKey: key, isForbidden, daysAfter, riskAr, riskEn, source }) => ({
        ...{ key, isForbidden, daysAfter, source },
        risk: { ar: riskAr, en: riskEn },
      })),
    });
    return { medicines, findings: [...doses, ...pairFindings] };
  }

  async lastWeight(tx: Tx, patientId: number, at: Date): Promise<number | null> {
    const since = new Date(at.getTime() - weightLastsDays * 86_400_000);
    const last = await tx.measurement.findFirst({
      where: { visit: { patientId, startsAt: { gte: since, lte: at } }, weightKg: { not: null } },
      orderBy: { takenAt: 'desc' },
    });
    return last?.weightKg ? Number(last.weightKg) : null;
  }

  private finish(actor: StaffActor, id: number, version: number, data: object, action: string) {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'prescriptions', id))) throw notFound();
      const prescription = await tx.prescription.findUniqueOrThrow({ where: { id } });
      if (prescription.cancelledAt || prescription.dispensedAt) throw new Problem('already_closed', 409);
      if (prescription.version !== version) throw outdated();
      await tx.prescription.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
      await this.audit.record(tx, actor, { action, type: 'Prescription', id, after: data as Record<string, unknown> });
    });
  }
}
