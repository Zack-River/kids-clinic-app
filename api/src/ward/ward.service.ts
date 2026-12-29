import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import type { DoseInput, MapFilter, NoteText, OrderInput, SignsInput, StopOrder } from '../beds/beds.schemas.js';
import { yearsOld } from '../beds/beds.service.js';
import { notFound, Problem } from '../common/problem.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { Prisma, WardMedicine } from '../generated/prisma/client.js';
import { PrescriptionsService } from '../prescriptions/prescriptions.service.js';
import { type Danger, dangerOf, nextAfter, scoredFrom, scoreOf } from './score.js';

const hour = 3_600_000;
/** A dose may be given this long before its time, and counts as late after this long. */
const early = hour;
const late = hour / 2;
/** Doses missed longer ago are history, not work. */
const lookBack = 24 * hour;

const isRisky = (danger: Danger) => danger === 'urgent' || danger === 'emergency';

const author = { select: { name: true, title: true } } as const;
const signsOf = (row: Prisma.VitalSignGetPayload<object>) => ({ ...row, temperatureC: Number(row.temperatureC) });

/** The times a medicine is due between two moments. */
export function dueTimes(
  { startsAt, endsAt, stoppedAt, everyHours }: Pick<WardMedicine, 'startsAt' | 'endsAt' | 'stoppedAt' | 'everyHours'>,
  from: number,
  to: number,
): number[] {
  const step = everyHours * hour;
  const start = startsAt.getTime();
  const end = Math.min(endsAt.getTime() - 1, stoppedAt?.getTime() ?? Infinity, to);
  const times: number[] = [];
  for (let at = start + Math.max(0, Math.ceil((from - start) / step)) * step; at <= end; at += step) times.push(at);
  return times;
}

/** The care of patients in bed: signs, notes, and medicines on time. */
@Injectable()
export class WardService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly prescriptions: PrescriptionsService,
  ) {}

  /** The whole stay. Reception sees the place and the dates, without anything medical. */
  async one(actor: StaffActor, id: number) {
    const found = await this.database.admission.findUnique({
      where: { id },
      include: {
        patient: { select: { id: true, fullName: true, birthDate: true, sex: true, allergiesReviewedAt: true } },
        department: { select: { id: true, nameAr: true, nameEn: true } },
        doctor: { select: { id: true, name: true, title: true } },
        stays: {
          where: { status: { not: 'CANCELLED' } },
          include: { bed: { select: { id: true, label: true, room: { select: { id: true, name: true } } } } },
          orderBy: { id: 'asc' },
        },
        bill: { select: { id: true, status: true } },
      },
    });
    if (!found) throw notFound();
    const { reason, summary, openPatientId: _, createdById: __, weightKg, ...rest } = found;
    const stay = {
      ...rest,
      stays: rest.stays.map(({ nightPrice, ...one }) => ({ ...one, nightPrice: Number(nightPrice) })),
    };
    if (!actor.can.has('ward')) return stay;
    const [vitals, notes, medicines, allergies, diseases] = await Promise.all([
      this.database.vitalSign.findMany({
        where: { admissionId: id },
        include: { takenBy: author },
        orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
        take: 60,
      }),
      this.database.wardNote.findMany({
        where: { admissionId: id },
        include: { author },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      this.database.wardMedicine.findMany({
        where: { admissionId: id },
        include: {
          medicine: { select: { name: true, strengthLabel: true, form: true } },
          orderedBy: author,
          doses: { include: { doneBy: author }, orderBy: { dueAt: 'desc' }, take: 12 },
        },
        orderBy: { id: 'desc' },
      }),
      this.database.allergy.findMany({
        where: { patientId: found.patientId, endedAt: null },
        select: { id: true, substance: true, severity: true },
      }),
      this.database.diseaseCase.findMany({
        where: { admissionId: id, withdrawnAt: null },
        select: {
          id: true,
          foundAt: true,
          contagiousFrom: true,
          note: true,
          disease: { select: { id: true, nameAr: true, nameEn: true, spread: true } },
          recordedBy: author,
        },
        orderBy: { foundAt: 'desc' },
      }),
    ]);
    const isScored = yearsOld(found.patient.birthDate) >= scoredFrom;
    return {
      ...stay,
      care: {
        reason,
        summary,
        weightKg: weightKg === null ? null : Number(weightKg),
        isScored,
        allergies,
        diseases,
        vitals: vitals.map(signsOf),
        nextSigns: this.nextSigns(vitals[0], found.admittedAt, isScored),
        notes,
        medicines: medicines.map(({ doses, amountPerDose, ...order }) => ({
          ...order,
          amountPerDose: Number(amountPerDose),
          doses,
          due: this.waiting(
            order,
            doses.map(({ dueAt }) => dueAt),
          ).slice(-6),
        })),
      },
    };
  }

  addSigns(actor: StaffActor, admissionId: number, input: SignsInput) {
    return this.database.write(async (tx) => {
      const { patient } = await this.inside(tx, admissionId);
      return this.takeSigns(tx, actor, { admissionId }, patient.birthDate, input);
    });
  }

  /** Also used by emergency. */
  async takeSigns(
    tx: Tx,
    actor: StaffActor,
    place: { admissionId: number } | { emergencyId: number },
    birthDate: Date | undefined,
    input: SignsInput,
  ) {
    const isScored = birthDate !== undefined && yearsOld(birthDate) >= scoredFrom;
    const found = isScored ? scoreOf(input) : undefined;
    const { id } = await tx.vitalSign.create({
      data: { ...input, ...place, score: found?.score, takenById: actor.id },
    });
    const danger = found && dangerOf(found.score, found.highest);
    const [type, subject] =
      'admissionId' in place ? ['Admission', place.admissionId] : ['EmergencyCase', place.emergencyId];
    await this.audit.record(tx, actor, {
      action: 'signs_taken',
      type: type as string,
      id: subject as number,
      after: { score: found?.score ?? null },
    });
    return { id, score: found?.score ?? null, danger: danger ?? null };
  }

  addNote(actor: StaffActor, admissionId: number, { note }: NoteText) {
    return this.database.write(async (tx) => {
      await this.inside(tx, admissionId);
      const { id } = await tx.wardNote.create({ data: { admissionId, note, authorId: actor.id } });
      await this.audit.record(tx, actor, { action: 'note_added', type: 'Admission', id: admissionId });
      return { id };
    });
  }

  /** The same allergy and dose check as a prescription. An allergy stops it, a warning needs a reason. */
  order(actor: StaffActor, admissionId: number, { days, startsAt, ...input }: OrderInput) {
    return this.database.write(async (tx) => {
      const { patient, weightKg: own } = await this.inside(tx, admissionId);
      if (!patient.allergiesReviewedAt) throw new Problem('allergies_not_reviewed', 409);
      const now = new Date();
      const weightKg = own ? Number(own) : await this.prescriptions.lastWeight(tx, patient.id, now);
      const running = await tx.wardMedicine.findMany({
        where: { admissionId, stoppedAt: null, endsAt: { gt: now } },
        select: { medicineId: true, amountPerDose: true, everyHours: true },
      });
      // What is already given counts too, so the same ingredient in two orders is one daily dose.
      const items = [input, ...running].map(({ medicineId, amountPerDose, everyHours }) => ({
        medicineId,
        amountPerDose: Number(amountPerDose),
        timesPerDay: 24 / everyHours,
      }));
      const all = await this.prescriptions.examinePatient(tx, { patient, weightKg, at: now, items });
      const findings = all.findings.filter(({ item }) => item === 0);
      if (findings.some(({ level }) => level === 'stop'))
        throw new Problem('allergy_stop', 422, undefined, { findings });
      if (!input.overrideReason && findings.some(({ level }) => level === 'warn'))
        throw new Problem('check_fields', 422, { overrideReason: 'needed' }, { findings });

      const start = startsAt ?? now;
      if (start.getTime() < now.getTime() - hour) throw new Problem('check_fields', 422, { startsAt: 'in_the_past' });
      start.setUTCSeconds(0, 0);
      const endsAt = new Date(start.getTime() + days * 24 * hour);
      const { id } = await tx.wardMedicine.create({
        data: { ...input, admissionId, startsAt: start, endsAt, orderedById: actor.id },
      });
      await this.audit.record(tx, actor, {
        action: 'medicine_ordered',
        type: 'Admission',
        id: admissionId,
        after: { ...input, days, ...(findings.length && { warnings: findings }) },
      });
      return { id, findings };
    });
  }

  stop(actor: StaffActor, id: number, { reason }: StopOrder): Promise<void> {
    return this.database.write(async (tx) => {
      const order = await this.holdOrder(tx, id);
      if (order.stoppedAt) throw new Problem('already_closed', 409);
      await tx.wardMedicine.update({ where: { id }, data: { stoppedAt: new Date(), stopReason: reason } });
      const after = { medicineId: order.medicineId, reason };
      await this.audit.record(tx, actor, {
        action: 'medicine_stopped',
        type: 'Admission',
        id: order.admissionId,
        after,
      });
    });
  }

  /** One row for each due time. Two nurses who press together give one dose. */
  give(actor: StaffActor, id: number, { dueAt, state, note }: DoseInput) {
    return this.database.write(async (tx) => {
      const order = await this.holdOrder(tx, id);
      const now = Date.now();
      const at = dueAt.getTime();
      if (!dueTimes(order, at, at).includes(at)) throw new Problem('not_due', 409);
      if (at > now + early) throw new Problem('dose_too_early', 409);
      if (await tx.wardDose.count({ where: { wardMedicineId: id, dueAt } })) throw new Problem('dose_done', 409);
      if (state === 'GIVEN') {
        // A late dose given just now must not be followed at once by the next.
        const last = await tx.wardDose.findFirst({
          where: { wardMedicineId: id, state: 'GIVEN' },
          orderBy: { doneAt: 'desc' },
        });
        if (last && now - last.doneAt.getTime() < (order.everyHours * hour) / 2) throw new Problem('too_soon', 409);
      }
      const dose = await tx.wardDose.create({ data: { wardMedicineId: id, dueAt, state, note, doneById: actor.id } });
      const after = { medicineId: order.medicineId, dueAt, state, note };
      await this.audit.record(tx, actor, { action: 'dose_recorded', type: 'Admission', id: order.admissionId, after });
      return { id: dose.id };
    });
  }

  /** Everyone in bed, with how they are, when their signs are due, and the doses that nobody has dealt with. */
  private async inBed(where: Prisma.AdmissionWhereInput, take?: number) {
    const now = Date.now();
    const stays = await this.database.admission.findMany({
      where: { ...where, status: 'ADMITTED' },
      select: {
        id: true,
        admittedAt: true,
        patient: { select: { id: true, fullName: true, birthDate: true } },
        stays: {
          where: { status: 'OCCUPIED' },
          select: { bed: { select: { id: true, label: true, room: { select: { name: true } } } } },
        },
        medicines: {
          where: {
            startsAt: { lte: new Date(now + early) },
            endsAt: { gt: new Date(now - lookBack) },
            stoppedAt: null,
          },
          include: {
            medicine: { select: { name: true, strengthLabel: true } },
            doses: { where: { dueAt: { gte: new Date(now - lookBack) } }, select: { dueAt: true } },
          },
        },
      },
      orderBy: { id: 'asc' },
      take,
    });
    const ids = stays.map(({ id }) => id);
    const latest = ids.length
      ? await this.database.vitalSign.findMany({
          where: { admissionId: { in: ids }, takenAt: { gte: new Date(now - 3 * lookBack) } },
          orderBy: [{ takenAt: 'desc' }, { id: 'desc' }],
        })
      : [];
    const signs = Map.groupBy(latest, ({ admissionId }) => admissionId!);
    return stays.map((stay) => {
      const [last, before] = signs.get(stay.id) ?? [];
      const isScored = yearsOld(stay.patient.birthDate) >= scoredFrom;
      const next = this.nextSigns(last, stay.admittedAt, isScored);
      const found = last && isScored ? scoreOf({ ...last, temperatureC: Number(last.temperatureC) }) : undefined;
      const danger = found ? dangerOf(found.score, found.highest) : 'low';
      const bed = stay.stays[0]?.bed;
      return {
        bedId: bed?.id,
        about: { admissionId: stay.id, patient: stay.patient, place: bed ? `${bed.room.name} / ${bed.label}` : '' },
        signs: {
          score: last?.score ?? null,
          danger,
          rose: Math.max(0, (last?.score ?? 0) - (before?.score ?? last?.score ?? 0)),
          takenAt: last?.takenAt ?? null,
          nextAt: next,
          isLate: next.getTime() < now,
        },
        doses: stay.medicines.flatMap((order) =>
          this.waiting(
            order,
            order.doses.map(({ dueAt }) => dueAt),
          ).map((dueAt) => ({
            orderId: order.id,
            medicine: `${order.medicine.name} ${order.medicine.strengthLabel}`,
            amount: Number(order.amountPerDose),
            dueAt,
            isLate: dueAt.getTime() < now - late,
          })),
        ),
      };
    });
  }

  /** What the nurses of a ward should do next: patients who get worse, late signs, and doses due. */
  async work(departmentId?: number) {
    const all = await this.inBed({ departmentId }, 1500);
    const watch = all
      .filter(({ signs }) => signs.isLate || isRisky(signs.danger) || signs.rose >= 3)
      .map(({ about, signs }) => ({ ...about, ...signs }));
    const doses = all.flatMap(({ about, doses: due }) => due.map((dose) => ({ ...about, ...dose })));
    return {
      patients: all.length,
      watch: watch.sort(
        (one, two) => (two.score ?? 0) - (one.score ?? 0) || one.nextAt.getTime() - two.nextAt.getTime(),
      ),
      doses: doses.sort((one, two) => one.dueAt.getTime() - two.dueAt.getTime()).slice(0, 300),
    };
  }

  /** The marks on the map of beds. Only beds that need someone are in the answer. */
  async alerts({ departmentId, roomId }: MapFilter) {
    const bed = { roomId, room: { departmentId } };
    const all = await this.inBed({ stays: { some: { status: 'OCCUPIED', bed } } });
    return all
      .map(({ bedId, signs, doses }) => ({
        bedId,
        danger: isRisky(signs.danger) ? signs.danger : null,
        signsLate: signs.isLate,
        doseLate: doses.some(({ isLate }) => isLate),
      }))
      .filter(({ danger, signsLate, doseLate }) => danger || signsLate || doseLate);
  }

  /** Due times of the last day, up to an hour ahead, that nobody has dealt with. */
  private waiting(order: Parameters<typeof dueTimes>[0], done: Date[]): Date[] {
    const now = Date.now();
    const handled = new Set(done.map((at) => at.getTime()));
    return dueTimes(order, now - lookBack, now + early)
      .filter((at) => !handled.has(at))
      .map((at) => new Date(at));
  }

  private nextSigns(
    last: Prisma.VitalSignGetPayload<object> | undefined,
    admittedAt: Date | null,
    isScored: boolean,
  ): Date {
    if (!last) return new Date((admittedAt?.getTime() ?? Date.now()) + hour);
    const found = isScored ? scoreOf(signsOf(last)) : undefined;
    const hours = found ? nextAfter[dangerOf(found.score, found.highest)] : 4;
    return new Date(last.takenAt.getTime() + hours * hour);
  }

  private async inside(tx: Tx, id: number) {
    if (!(await lock(tx, 'admissions', id))) throw notFound();
    const admission = await tx.admission.findUniqueOrThrow({
      where: { id },
      include: { patient: { include: { allergies: { where: { endedAt: null } } } } },
    });
    if (admission.status !== 'ADMITTED') throw new Problem('not_admitted', 409);
    return admission;
  }

  private async holdOrder(tx: Tx, id: number): Promise<WardMedicine> {
    if (!(await lock(tx, 'ward_medicines', id))) throw notFound();
    return tx.wardMedicine.findUniqueOrThrow({ where: { id } });
  }
}
