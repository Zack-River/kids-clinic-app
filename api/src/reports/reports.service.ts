import { Injectable } from '@nestjs/common';
import { addDays, dayBounds, daysBetween, isoDay, localDay } from '../common/clock.js';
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
          visit: { select: { child: { select: { fullName: true } } } },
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
          row.visit.child.fullName,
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

  /** Today at a glance, and how the last weeks went. */
  async dashboard(range: Range) {
    const { from, to, start, end } = this.read(range, 29);
    const zone = this.config.timezone;
    const today = dayBounds(localDay(new Date(), zone), zone);
    const [now, slots, wait, requests, income] = await Promise.all([
      this.database.visit.groupBy({
        by: ['status'],
        where: { startsAt: { gte: today.from, lt: today.to } },
        _count: true,
      }),
      this.database.$queryRaw<{ slot: number; status: VisitStatus; count: bigint }[]>`
        SELECT ${quarter('starts_at')} AS slot, status, COUNT(*) AS count
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end} GROUP BY slot, status`,
      this.database.$queryRaw<{ minutes: Prisma.Decimal | null }[]>`
        SELECT AVG(TIMESTAMPDIFF(SECOND, checked_in_at, called_at)) / 60 AS minutes
        FROM visits WHERE starts_at >= ${start} AND starts_at < ${end} AND called_at IS NOT NULL`,
      this.database.visit.count({ where: { status: 'REQUESTED' } }),
      this.money({ from: localDay(new Date(), zone), to: localDay(new Date(), zone) }),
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
    const minutes = wait[0]?.minutes;
    return {
      today: Object.fromEntries(now.map(({ status, _count }) => [status, _count])) as Partial<
        Record<VisitStatus, number>
      >,
      incomeToday: cents(income.total.taken - income.total.refunded),
      requests,
      from,
      to,
      seen,
      missed,
      cancelled: sum('cancelled'),
      /** Of the visits that should have happened, in percent. */
      missedRate: seen + missed ? Math.round((1000 * missed) / (seen + missed)) / 10 : null,
      averageWait: minutes === null || minutes === undefined ? null : Math.round(Number(minutes) * 10) / 10,
      days: rows,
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
