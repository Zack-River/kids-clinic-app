import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { addDays, daysBetween, isoDay, localDay, weekday } from '../common/clock.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { liveGap, planCatchUp, setAside } from './catch-up.js';
import { dueDoses, gapOf, usualGapDays } from './due.js';
import { VaccineScheduleService } from './schedule.service.js';
import { StockService } from './stock.service.js';
import type { Elsewhere, Give, LateFilter, Void } from './vaccines.schemas.js';

const pageSize = 50;

@Injectable()
export class VaccinationsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly schedule: VaccineScheduleService,
    private readonly stock: StockService,
  ) {}

  /** The vaccine card: what was given, and what comes next. */
  async card(patientId: number) {
    const patient = await this.database.patient.findUnique({ where: { id: patientId }, select: { birthDate: true } });
    if (!patient) throw notFound();
    const today = this.today();
    const [rows, plan] = await Promise.all([
      this.database.vaccination.findMany({
        where: { patientId },
        include: {
          vaccine: { select: { name: true } },
          batch: { select: { batchNumber: true } },
          givenBy: { select: { name: true } },
        },
        orderBy: [{ givenOn: 'asc' }, { id: 'asc' }],
      }),
      this.schedule.current(this.database, today),
    ]);
    const names = new Map(plan.map(({ vaccineId, vaccine }) => [vaccineId, vaccine.name]));
    const given = rows.map((row) => ({ ...row, givenOn: isoDay(row.givenOn) }));
    const due = dueDoses(isoDay(patient.birthDate), today, plan, given).map((dose) => ({
      ...dose,
      vaccine: names.get(dose.vaccineId)!,
    }));
    return { given, due };
  }

  /** Every dose still missing, in as few visits as the rules, the calendar and a fair wait allow. */
  async plan(patientId: number) {
    const patient = await this.database.patient.findUnique({ where: { id: patientId }, select: { birthDate: true } });
    if (!patient) throw notFound();
    const today = this.today();
    const [given, doses, stock, hours, absences] = await Promise.all([
      this.database.vaccination.findMany({
        where: { patientId, voidedAt: null },
        select: { vaccineId: true, doseNumber: true, givenOn: true, vaccine: { select: { isLive: true } } },
      }),
      this.schedule.current(this.database, today),
      this.stock.list(),
      this.database.doctorHour.findMany({
        where: { doctor: { isActive: true } },
        select: { doctorId: true, weekday: true },
      }),
      this.database.doctorAbsence.findMany({ where: { endsOn: { gte: new Date(today) } } }),
    ]);
    const start = new Date(today);
    const dayOf = (date: Date) => daysBetween(start, date);
    const birth = dayOf(patient.birthDate);
    const live = given.filter(({ vaccine }) => vaccine.isLive).map(({ givenOn }) => dayOf(givenOn));
    const away = absences.map(({ doctorId, startsOn, endsOn }) => ({
      doctorId,
      from: dayOf(startsOn),
      to: dayOf(endsOn),
    }));

    const needs = [...Map.groupBy(doses, ({ vaccineId }) => vaccineId)].flatMap(([vaccineId, all]) => {
      const done = new Map(
        given.flatMap((one) => (one.vaccineId === vaccineId ? [[one.doseNumber, dayOf(one.givenOn)] as const] : [])),
      );
      const missing = all.filter(({ doseNumber }) => !done.has(doseNumber));
      if (!missing.length) return [];
      return [
        {
          vaccineId,
          isLive: all[0].vaccine.isLive,
          last: done.get(missing[0].doseNumber - 1),
          doses: missing.map((dose) => ({
            doseNumber: dose.doseNumber,
            due: birth + dose.dueAgeDays,
            gap: gapOf(dose),
          })),
        },
      ];
    });
    const found = planCatchUp({
      today: 0,
      needs,
      lastLive: live.length ? Math.max(...live) : undefined,
      isOpen: (day) => {
        const on = weekday(addDays(today, day));
        return hours.some(
          (hour) =>
            hour.weekday === on &&
            !away.some(({ doctorId, from, to }) => doctorId === hour.doctorId && from <= day && day <= to),
        );
      },
    });
    const batches = stock.flatMap(({ id, batches }) =>
      batches
        .filter(({ state }) => state !== 'expired')
        .map((batch) => ({ ...batch, vaccineId: id, expiresOn: dayOf(new Date(batch.expiresOn)) })),
    );
    const held = setAside(found.visits, batches);
    const names = new Map(doses.map(({ vaccineId, vaccine }) => [vaccineId, vaccine.name]));
    return {
      visits: found.visits.map(({ day, doses }) => ({
        on: addDays(today, day),
        doses: doses.map(({ late: _, ...dose }) => ({
          ...dose,
          vaccine: names.get(dose.vaccineId)!,
          batch: held.get(`${dose.vaccineId}:${dose.doseNumber}`)?.batchNumber ?? null,
        })),
      })),
      isProven: found.isProven,
      plainVisits: found.plain.visits,
      /** Days all doses together wait longer than with a visit for each date. */
      extraWait: Math.max(0, found.late - found.plain.late),
    };
  }

  give(actor: StaffActor, patientId: number, { batchId, doseNumber, visitId, note }: Give) {
    return this.database.write(async (tx) => {
      const patient = await this.hold(tx, patientId);
      const batch = await this.stock.hold(tx, batchId);
      const today = this.today();
      if (batch.expiresOn < today) throw new Problem('batch_expired', 409);
      if (batch.left < 1) throw new Problem('batch_empty', 409);
      const { vaccineId } = batch;
      await this.refuseRepeat(tx, patientId, vaccineId, doseNumber);
      await this.refuseCloseLive(tx, patientId, vaccineId, today);
      const checked = await this.checkTiming(tx, patientId, patient.birthDate, vaccineId, doseNumber, today);

      const data = { patientId, vaccineId, doseNumber, batchId, visitId, note, givenOn: new Date(today) };
      const dose = await tx.vaccination.create({ data: { ...data, givenById: actor.id, recordedById: actor.id } });
      await tx.stockMove.create({
        data: { batchId, changeBy: -1, reason: 'GIVEN', vaccinationId: dose.id, userId: actor.id },
      });
      const after = { vaccineId, doseNumber, batchId };
      await this.audit.record(tx, actor, { action: 'vaccine_given', type: 'Patient', id: patientId, after });
      return { id: dose.id, checked };
    });
  }

  /** Copied from the family's card, so only the date itself can be checked. */
  recordElsewhere(actor: StaffActor, patientId: number, input: Elsewhere) {
    return this.database.write(async (tx) => {
      const patient = await this.hold(tx, patientId);
      if (input.givenOn > this.today() || input.givenOn < isoDay(patient.birthDate)) {
        throw new Problem('check_fields', 422, { givenOn: 'impossible' });
      }
      if (!(await tx.vaccine.count({ where: { id: input.vaccineId } }))) {
        throw new Problem('check_fields', 422, { vaccineId: 'not_available' });
      }
      await this.refuseRepeat(tx, patientId, input.vaccineId, input.doseNumber);
      const data = {
        ...input,
        patientId,
        givenOn: new Date(input.givenOn),
        givenElsewhere: true,
        recordedById: actor.id,
      };
      const dose = await tx.vaccination.create({ data });
      await this.audit.record(tx, actor, { action: 'vaccine_copied', type: 'Patient', id: patientId, after: input });
      return { id: dose.id };
    });
  }

  /** Keeps the wrong row, crossed out. Its number can be used again. */
  void(actor: StaffActor, id: number, { reason, version }: Void) {
    return this.database.write(async (tx) => {
      const seen = await tx.vaccination.findUnique({ where: { id } });
      if (!seen) throw notFound();
      await lock(tx, 'patients', seen.patientId);
      const dose = await tx.vaccination.findUniqueOrThrow({ where: { id } });
      if (dose.voidedAt) throw new Problem('already_closed', 409);
      if (dose.version !== version) throw outdated();
      const data = { voidedAt: new Date(), voidReason: reason, doseNumber: null, version: { increment: 1 } };
      await tx.vaccination.update({ where: { id }, data });
      if (dose.batchId) {
        const back = {
          batchId: dose.batchId,
          changeBy: 1,
          reason: 'RETURNED' as const,
          vaccinationId: id,
          userId: actor.id,
        };
        await tx.stockMove.create({ data: back });
      }
      const before = { vaccineId: dose.vaccineId, doseNumber: dose.doseNumber };
      await this.audit.record(tx, actor, {
        action: 'vaccine_voided',
        type: 'Patient',
        id: dose.patientId,
        before,
        after: { reason },
      });
    });
  }

  /** Patients whose next dose has passed its date, longest wait first, with a number to call. */
  late({ page, ...filter }: LateFilter) {
    const yesterday = addDays(this.today(), -1);
    return this.waiting({ ...filter, from: '1900-01-01', to: yesterday, limit: pageSize, offset: page * pageSize });
  }

  /** Each patient's next missing dose of each vaccine, when it is due between two days. */
  async waiting(filter: {
    from: string;
    to: string;
    underYears: number;
    vaccineId?: number;
    limit: number;
    offset?: number;
  }) {
    const { from, to, underYears, vaccineId, limit, offset = 0 } = filter;
    const today = this.today();
    const plan = (await this.schedule.current(this.database, today)).filter(
      (dose) => !vaccineId || dose.vaccineId === vaccineId,
    );
    if (!plan.length) return [];
    const oldest = addDays(today, -Math.round(underYears * 365.25));
    // Only the first missing dose counts: a later one waits for it.
    const rows = await this.database.$queryRaw<
      {
        patientId: bigint;
        scheduleId: bigint;
        fullName: string;
        birthDate: Date;
        phone: string | null;
        vaccine: string;
        doseNumber: number;
        dueOn: Date;
      }[]
    >`
      SELECT * FROM (
        SELECT c.id AS patientId, s.id AS scheduleId, c.full_name AS fullName, c.birth_date AS birthDate, g.phone,
          x.name AS vaccine, s.dose_number AS doseNumber,
          CAST(GREATEST(
            DATE_ADD(c.birth_date, INTERVAL s.due_age_days DAY),
            COALESCE(DATE_ADD(p.given_on, INTERVAL COALESCE(s.min_gap_days, ${usualGapDays}) DAY), c.birth_date)
          ) AS DATE) AS dueOn
        FROM vaccine_schedule s
        JOIN vaccines x ON x.id = s.vaccine_id
        JOIN patients c ON c.archived_at IS NULL AND c.birth_date > ${oldest}
          AND c.birth_date <= DATE_SUB(${to}, INTERVAL s.due_age_days DAY)
        LEFT JOIN guardians g ON g.id = c.primary_guardian_id
        LEFT JOIN vaccinations v ON v.patient_id = c.id AND v.vaccine_id = s.vaccine_id AND v.dose_number = s.dose_number
        LEFT JOIN vaccinations p ON p.patient_id = c.id AND p.vaccine_id = s.vaccine_id AND p.dose_number = s.dose_number - 1
        WHERE s.id IN (${Prisma.join(plan.map(({ id }) => id))})
          AND v.id IS NULL AND (s.dose_number = 1 OR p.id IS NOT NULL)
          -- The later of the two dates counts, so one of them must reach the period. This skips most rows early.
          AND (c.birth_date >= DATE_SUB(${from}, INTERVAL s.due_age_days DAY)
            OR p.given_on >= DATE_SUB(${from}, INTERVAL COALESCE(s.min_gap_days, ${usualGapDays}) DAY))
      ) AS waiting
      WHERE dueOn BETWEEN ${from} AND ${to}
      ORDER BY dueOn, patientId, vaccine
      LIMIT ${limit} OFFSET ${offset}`;
    return rows.map((row) => ({
      ...row,
      patientId: Number(row.patientId),
      scheduleId: Number(row.scheduleId),
      birthDate: isoDay(row.birthDate),
      dueOn: isoDay(row.dueOn),
    }));
  }

  /** Whether a planned dose has still not been given. */
  async isMissing(patientId: number, scheduleId: number): Promise<boolean> {
    const dose = await this.database.vaccineSchedule.findUniqueOrThrow({ where: { id: scheduleId } });
    const { vaccineId, doseNumber } = dose;
    return !(await this.database.vaccination.count({ where: { patientId, vaccineId, doseNumber } }));
  }

  /** Refuses a dose that is too early to count. Without an approved schedule it cannot tell. */
  private async checkTiming(
    tx: Tx,
    patientId: number,
    birth: Date,
    vaccineId: number,
    doseNumber: number,
    today: string,
  ): Promise<boolean> {
    const doses = (await this.schedule.current(tx, today)).filter((dose) => dose.vaccineId === vaccineId);
    if (!doses.length) return false;
    const dose = doses.find((one) => one.doseNumber === doseNumber);
    if (!dose) throw new Problem('check_fields', 422, { doseNumber: 'not_in_schedule' });
    const oldEnough = addDays(isoDay(birth), dose.minAgeDays);
    if (today < oldEnough) throw new Problem('too_early', 409, undefined, { from: oldEnough });
    if (doseNumber > 1) {
      const before = await tx.vaccination.findFirst({ where: { patientId, vaccineId, doseNumber: doseNumber - 1 } });
      if (!before) throw new Problem('dose_before_missing', 409);
      const earliest = addDays(isoDay(before.givenOn), gapOf(dose));
      if (today < earliest) throw new Problem('too_soon', 409, undefined, { from: earliest });
    }
    return true;
  }

  /** Two live vaccines given days apart weaken each other: the same day or four weeks. */
  private async refuseCloseLive(tx: Tx, patientId: number, vaccineId: number, today: string): Promise<void> {
    const { isLive } = await tx.vaccine.findUniqueOrThrow({ where: { id: vaccineId }, select: { isLive: true } });
    if (!isLive) return;
    const close = await tx.vaccination.findFirst({
      where: {
        patientId,
        voidedAt: null,
        vaccineId: { not: vaccineId },
        vaccine: { isLive: true },
        givenOn: { gt: new Date(addDays(today, -liveGap)), lt: new Date(today) },
      },
      orderBy: { givenOn: 'desc' },
    });
    if (close) throw new Problem('live_too_close', 409, undefined, { from: addDays(isoDay(close.givenOn), liveGap) });
  }

  private async refuseRepeat(tx: Tx, patientId: number, vaccineId: number, doseNumber: number): Promise<void> {
    if (await tx.vaccination.count({ where: { patientId, vaccineId, doseNumber } }))
      throw new Problem('already_given', 409);
  }

  private async hold(tx: Tx, patientId: number) {
    if (!(await lock(tx, 'patients', patientId))) throw notFound();
    const patient = await tx.patient.findUniqueOrThrow({
      where: { id: patientId },
      select: { birthDate: true, archivedAt: true },
    });
    if (patient.archivedAt) throw new Problem('patient_archived', 409);
    return patient;
  }

  private today = (): string => localDay(new Date(), this.config.timezone);
}
