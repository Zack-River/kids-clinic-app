import { Injectable } from '@nestjs/common';
import { addDays, dayBounds, daysBetween, isoDay, localDay, localMinute, weekday } from '../common/clock.js';
import { Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PaymentMethod, VisitStatus } from '../generated/prisma/enums.js';
import { LedgerService } from '../money/ledger.service.js';
import type { Range } from '../money/money.schemas.js';
import { toCsv } from './csv.js';

/** Quarters of an hour since 1970 fall inside one local day in every time zone. */
const quarter = (column: string) => Prisma.raw(`TIMESTAMPDIFF(MINUTE, '1970-01-01', ${column}) DIV 15`);
const emptyDay = () => ({ taken: 0, refunded: 0, income: 0, expenses: 0 });
const cents = (value: number) => Math.round(value * 100) / 100;
/** An average from the database, with one decimal. */
const tenths = (value: Prisma.Decimal | null | undefined) =>
  value === null || value === undefined ? null : Math.round(Number(value) * 10) / 10;
/** Of the visits that should have happened, in percent. */
const missedRate = (seen: number, missed: number) =>
  seen + missed ? Math.round((1000 * missed) / (seen + missed)) / 10 : null;

const words = {
  PAYMENT: 'دفعة',
  REFUND: 'استرداد',
  INCOME: 'إيراد',
  EXPENSE: 'مصروف',
  CASH: 'نقدي',
  CARD: 'بطاقة',
  TRANSFER: 'تحويل',
  WALLET: 'محفظة',
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly ledger: LedgerService,
  ) {}

  /** Money of each day and in total. */
  async money(range: Range) {
    const { from, to, start, end } = this.read(range);
    const [payments, entries, methods] = await Promise.all([
      this.database.$queryRaw<{ slot: number; taken: Prisma.Decimal; refunded: Prisma.Decimal }[]>`
        SELECT ${quarter('paid_at')} AS slot, SUM(IF(amount > 0, amount, 0)) AS taken, SUM(IF(amount < 0, -amount, 0)) AS refunded
        FROM payments WHERE paid_at >= ${start} AND paid_at < ${end} GROUP BY slot`,
      this.database.ledgerEntry.groupBy({
        by: ['entryDate', 'type'],
        where: { entryDate: { gte: new Date(from), lte: new Date(to) }, voidedAt: null },
        _sum: { amount: true },
      }),
      this.database.payment.groupBy({
        by: ['method'],
        where: { paidAt: { gte: start, lt: end } },
        _sum: { amount: true },
      }),
    ]);

    const days = this.days(from, to, emptyDay);
    for (const { slot, taken, refunded } of payments) {
      const day = days.get(this.dayOf(slot))!;
      day.taken = cents(day.taken + Number(taken));
      day.refunded = cents(day.refunded + Number(refunded));
    }
    for (const { entryDate, type, _sum } of entries) {
      days.get(isoDay(entryDate))![type === 'INCOME' ? 'income' : 'expenses'] = Number(_sum.amount);
    }
    const rows = [...days].map(([day, sums]) => ({
      day,
      ...sums,
      net: cents(sums.taken - sums.refunded + sums.income - sums.expenses),
    }));
    const total = (key: 'taken' | 'refunded' | 'income' | 'expenses' | 'net') =>
      cents(rows.reduce((sum, row) => sum + row[key], 0));
    return {
      from,
      to,
      total: {
        taken: total('taken'),
        refunded: total('refunded'),
        income: total('income'),
        expenses: total('expenses'),
        net: total('net'),
      },
      byMethod: Object.fromEntries(methods.map(({ method, _sum }) => [method, Number(_sum.amount)])) as Partial<
        Record<PaymentMethod, number>
      >,
      days: rows,
    };
  }

  entries(range: Range) {
    const { from, to } = this.read(range);
    return this.ledger.list(from, to);
  }

  /** Every row behind the totals, for Excel. */
  async file(range: Range) {
    const { from, to, start, end } = this.read(range);
    const [payments, entries] = await Promise.all([
      this.database.payment.findMany({
        where: { paidAt: { gte: start, lt: end } },
        select: {
          id: true,
          paidAt: true,
          amount: true,
          method: true,
          note: true,
          takenBy: { select: { name: true } },
          visit: { select: { patient: { select: { fullName: true } } } },
          bill: { select: { patient: { select: { fullName: true } } } },
        },
      }),
      this.database.ledgerEntry.findMany({
        where: { entryDate: { gte: new Date(from), lte: new Date(to) }, voidedAt: null },
        include: { createdBy: { select: { name: true } } },
      }),
    ]);
    const rows = [
      ...payments.map((row) => {
        const day = localDay(row.paidAt, this.config.timezone);
        const kind = row.amount.isNegative() ? words.REFUND : words.PAYMENT;
        return [
          day,
          kind,
          (row.visit ?? row.bill)!.patient.fullName,
          words[row.method],
          Number(row.amount),
          row.note ?? '',
          row.takenBy.name,
        ];
      }),
      ...entries.map((row) => {
        const amount = Number(row.amount) * (row.type === 'INCOME' ? 1 : -1);
        return [isoDay(row.entryDate), words[row.type], row.title, '', amount, row.note ?? '', row.createdBy.name];
      }),
    ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return {
      name: `money-${from}-${to}.csv`,
      content: toCsv([['اليوم', 'النوع', 'البيان', 'طريقة الدفع', 'المبلغ', 'ملاحظة', 'الموظف'], ...rows]),
    };
  }

  /** Today at a glance, how the last weeks went, and the same number of days before them. */
  async dashboard(range: Range) {
    const { from, to } = this.read(range, 29);
    const zone = this.config.timezone;
    const day = localDay(new Date(), zone);
    const today = dayBounds(day, zone);
    const length = daysBetween(new Date(from), new Date(to)) + 1;
    const [now, requests, incomeToday, period, before] = await Promise.all([
      this.database.visit.groupBy({
        by: ['status'],
        where: { startsAt: { gte: today.from, lt: today.to } },
        _count: true,
      }),
      this.database.visit.count({ where: { status: 'REQUESTED' } }),
      this.income(today.from, today.to),
      this.period(from, to),
      this.period(addDays(from, -length), addDays(from, -1)),
    ]);
    const { days: _days, ...earlier } = before;
    return {
      today: Object.fromEntries(now.map(({ status, _count }) => [status, _count])) as Partial<
        Record<VisitStatus, number>
      >,
      incomeToday,
      requests,
      ...period,
      before: earlier,
    };
  }

  /** What patients paid, less what they got back. */
  private async income(from: Date, to: Date): Promise<number> {
    const { _sum } = await this.database.payment.aggregate({
      where: { paidAt: { gte: from, lt: to } },
      _sum: { amount: true },
    });
    return Number(_sum.amount ?? 0);
  }

  private async period(from: string, to: string) {
    const start = dayBounds(from, this.config.timezone).from;
    const end = dayBounds(to, this.config.timezone).to;
    const [slots, [wait], income] = await Promise.all([
      this.database.$queryRaw<{ slot: number; status: VisitStatus; count: bigint }[]>`
        SELECT ${quarter('starts_at')} AS slot, status, COUNT(*) AS count
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end} GROUP BY slot, status`,
      this.database.$queryRaw<{ minutes: Prisma.Decimal | null }[]>`
        SELECT AVG(TIMESTAMPDIFF(SECOND, checked_in_at, called_at)) / 60 AS minutes
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end} AND called_at IS NOT NULL`,
      this.income(start, end),
    ]);
    const days = this.days(from, to, () => ({ seen: 0, missed: 0, cancelled: 0 }));
    for (const { slot, status, count } of slots) {
      const day = days.get(this.dayOf(slot))!;
      if (status === 'COMPLETED' || status === 'WITH_DOCTOR' || status === 'CHECKED_IN') day.seen += Number(count);
      if (status === 'NO_SHOW') day.missed += Number(count);
      if (status === 'CANCELLED') day.cancelled += Number(count);
    }
    const rows = [...days].map(([day, counts]) => ({ day, ...counts }));
    const sum = (key: 'seen' | 'missed' | 'cancelled') => rows.reduce((total, row) => total + row[key], 0);
    const [seen, missed] = [sum('seen'), sum('missed')];
    return {
      from,
      to,
      seen,
      missed,
      cancelled: sum('cancelled'),
      missedRate: missedRate(seen, missed),
      averageWait: tenths(wait?.minutes),
      income,
      days: rows,
    };
  }

  /** Each doctor's visits, income and time, and when families arrive. */
  async doctors(range: Range) {
    const { from, to, start, end } = this.read(range, 29);
    const zone = this.config.timezone;
    const [people, visits, incomes, arrivals] = await Promise.all([
      this.database.user.findMany({
        where: { isPractitioner: true },
        select: { id: true, name: true, title: true, isActive: true },
        orderBy: { id: 'asc' },
      }),
      this.database.$queryRaw<
        ({ id: number } & Record<'seen' | 'missed' | 'cancelled', Prisma.Decimal> &
          Record<'wait' | 'inside', Prisma.Decimal | null>)[]
      >`
        SELECT doctor_id AS id,
          SUM(status IN ('CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED')) AS seen,
          SUM(status = 'NO_SHOW') AS missed,
          SUM(status = 'CANCELLED') AS cancelled,
          AVG(TIMESTAMPDIFF(SECOND, checked_in_at, called_at)) / 60 AS wait,
          AVG(TIMESTAMPDIFF(SECOND, called_at, completed_at)) / 60 AS inside
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end} GROUP BY doctor_id`,
      this.database.$queryRaw<{ id: number; income: Prisma.Decimal }[]>`
        SELECT visits.doctor_id AS id, SUM(payments.amount) AS income
        FROM payments JOIN visits ON visits.id = payments.visit_id
        WHERE payments.paid_at >= ${start} AND payments.paid_at < ${end} GROUP BY visits.doctor_id`,
      this.database.$queryRaw<{ slot: number; count: bigint }[]>`
        SELECT ${quarter('COALESCE(checked_in_at, starts_at)')} AS slot, COUNT(*) AS count
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end}
          AND status IN ('CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED') GROUP BY slot`,
    ]);
    const visitsOf = new Map(visits.map((row) => [Number(row.id), row]));
    const incomeOf = new Map(incomes.map((row) => [Number(row.id), Number(row.income)]));
    const [weekdays, hours] = [Array<number>(7).fill(0), Array<number>(24).fill(0)];
    for (const { slot, count } of arrivals) {
      const moment = new Date(Number(slot) * 900_000);
      weekdays[weekday(localDay(moment, zone))] += Number(count);
      hours[Math.floor(localMinute(moment, zone) / 60)] += Number(count);
    }
    return {
      from,
      to,
      doctors: people
        // Someone who left stays in the months they worked.
        .filter(({ id, isActive }) => isActive || visitsOf.has(id) || incomeOf.has(id))
        .map(({ id, name, title }) => {
          const row = visitsOf.get(id);
          const [seen, missed] = [Number(row?.seen ?? 0), Number(row?.missed ?? 0)];
          return {
            id,
            name,
            title,
            seen,
            missed,
            cancelled: Number(row?.cancelled ?? 0),
            missedRate: missedRate(seen, missed),
            averageWait: tenths(row?.wait),
            averageVisit: tenths(row?.inside),
            income: incomeOf.get(id) ?? 0,
          };
        }),
      weekdays,
      hours,
    };
  }

  /** The oldest debts first. The totals count every one, the list stops at 200. */
  async owed(range: Range) {
    const { from, to, start, end } = this.read(range, 89);
    const debts = Prisma.sql`
      SELECT visits.id, visits.fee, COALESCE(SUM(payments.amount), 0) AS paid, visits.starts_at
      FROM visits LEFT JOIN payments ON payments.visit_id = visits.id
      WHERE visits.starts_at >= ${start} AND visits.starts_at < ${end} AND visits.status = 'COMPLETED'
      GROUP BY visits.id HAVING visits.fee > paid`;
    const [[total], rows] = await Promise.all([
      this.database.$queryRaw<{ count: bigint; owed: Prisma.Decimal | null }[]>`
        SELECT COUNT(*) AS count, SUM(fee - paid) AS owed FROM (${debts}) AS debts`,
      this.database.$queryRaw<{ id: number; paid: Prisma.Decimal }[]>`
        SELECT id, paid FROM (${debts}) AS debts ORDER BY starts_at, id LIMIT 200`,
    ]);
    const paid = new Map(rows.map((row) => [Number(row.id), row.paid]));
    const visits = await this.database.visit.findMany({
      where: { id: { in: [...paid.keys()] } },
      select: {
        id: true,
        startsAt: true,
        fee: true,
        doctor: { select: { name: true, title: true } },
        patient: {
          select: {
            id: true,
            fullName: true,
            primaryGuardian: { select: { guardian: { select: { fullName: true, phone: true } } } },
          },
        },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return {
      from,
      to,
      count: Number(total.count),
      total: Number(total.owed ?? 0),
      visits: visits.map(({ fee, patient: { primaryGuardian, ...patient }, ...visit }) => ({
        ...visit,
        patient,
        guardian: primaryGuardian?.guardian ?? null,
        fee: Number(fee),
        paid: Number(paid.get(visit.id)!),
        left: Number(fee.minus(paid.get(visit.id)!)),
      })),
    };
  }

  /** Who did what: bookings, money taken and given back, and the last thing in the change log. */
  async team(range: Range) {
    const { from, to, start, end } = this.read(range, 29);
    const [people, payments, actions] = await Promise.all([
      this.database.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true, title: true, role: true, lastLoginAt: true },
        orderBy: { id: 'asc' },
      }),
      this.database.$queryRaw<
        { id: number; taken: Prisma.Decimal; refunded: Prisma.Decimal; refunds: Prisma.Decimal }[]
      >`
        SELECT taken_by_id AS id, SUM(IF(amount > 0, amount, 0)) AS taken,
          SUM(IF(amount < 0, -amount, 0)) AS refunded, SUM(amount < 0) AS refunds
        FROM payments WHERE paid_at >= ${start} AND paid_at < ${end} GROUP BY taken_by_id`,
      this.database.auditLog.groupBy({
        by: ['userId', 'action'],
        where: { createdAt: { gte: start, lt: end }, userId: { not: null } },
        _count: true,
        _max: { createdAt: true },
      }),
    ]);
    const moneyOf = new Map(payments.map((row) => [Number(row.id), row]));
    return {
      from,
      to,
      staff: people.map((person) => {
        const own = actions.filter(({ userId }) => userId === person.id);
        const money = moneyOf.get(person.id);
        const last = Math.max(0, ...own.map(({ _max }) => _max.createdAt?.getTime() ?? 0));
        return {
          ...person,
          booked: own.find(({ action }) => action === 'booked')?._count ?? 0,
          actions: own.reduce((sum, { _count }) => sum + _count, 0),
          lastActionAt: last ? new Date(last) : null,
          taken: Number(money?.taken ?? 0),
          refunded: Number(money?.refunded ?? 0),
          refunds: Number(money?.refunds ?? 0),
        };
      }),
    };
  }

  private dayOf = (slot: number | bigint) => localDay(new Date(Number(slot) * 900_000), this.config.timezone);

  private days<T>(from: string, to: string, empty: () => T): Map<string, T> {
    const days = new Map<string, T>();
    for (let day = from; day <= to; day = addDays(day, 1)) days.set(day, empty());
    return days;
  }

  /** This month so far, or the last days when a number is given. */
  private read(range: Range, back?: number) {
    const zone = this.config.timezone;
    const today = localDay(new Date(), zone);
    const to = range.to ?? today;
    const from = range.from ?? (back === undefined ? `${to.slice(0, 8)}01` : addDays(to, -back));
    if (from > to) throw new Problem('check_fields', 422, { to: 'ends_before_start' });
    if (daysBetween(new Date(from), new Date(to)) > 366) throw new Problem('check_fields', 422, { to: 'too_long' });
    return { from, to, start: dayBounds(from, zone).from, end: dayBounds(to, zone).to };
  }
}
