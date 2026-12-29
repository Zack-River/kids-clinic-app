import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { dayBounds, localDay } from '../common/clock.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import { type Payment, Prisma } from '../generated/prisma/client.js';
import { SettingsService } from '../settings/settings.service.js';
import type { DayInput, Fee, Pay, Refund } from './money.schemas.js';

/** What a payment is for. */
export type Subject = { visitId: number } | { billId: number };

/** What is still held for it: payments less refunds. */
export async function paidOn(tx: Tx, subject: Subject): Promise<Prisma.Decimal> {
  const { _sum } = await tx.payment.aggregate({ where: subject, _sum: { amount: true } });
  return _sum.amount ?? new Prisma.Decimal(0);
}
export const paidFor = (tx: Tx, visitId: number) => paidOn(tx, { visitId });
const subjectOf = ({ visitId, billId }: Payment): Subject => (visitId ? { visitId } : { billId: billId! });
const named = (subject: Subject) =>
  'visitId' in subject ? { type: 'Visit', id: subject.visitId } : { type: 'Bill', id: subject.billId };

const unpayable = ['REQUESTED', 'CANCELLED', 'NO_SHOW'];

/** A payment is never changed. A mistake is a second row that takes it back. */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  async ofVisit(visitId: number) {
    const visit = await this.database.visit.findUnique({
      where: { id: visitId },
      select: {
        fee: true,
        version: true,
        payments: { include: { takenBy: { select: { name: true } } }, orderBy: { id: 'asc' } },
      },
    });
    if (!visit) throw notFound();
    const paid = visit.payments.reduce((total, { amount }) => total.plus(amount), new Prisma.Decimal(0));
    const refunded = new Set(visit.payments.map(({ reversesId }) => reversesId));
    return {
      fee: Number(visit.fee),
      paid: Number(paid),
      left: Number(visit.fee.minus(paid)),
      version: visit.version,
      payments: visit.payments.map((row) => ({ ...row, amount: Number(row.amount), refunded: refunded.has(row.id) })),
    };
  }

  /** Who came that day and who still has to pay. */
  async balances({ day }: DayInput) {
    const zone = this.config.timezone;
    const { from, to } = dayBounds(day ?? localDay(new Date(), zone), zone);
    const visits = await this.database.visit.findMany({
      where: { startsAt: { gte: from, lt: to }, status: { notIn: ['REQUESTED', 'CANCELLED', 'NO_SHOW'] } },
      select: { id: true, fee: true, status: true, startsAt: true, patient: { select: { id: true, fullName: true } } },
      orderBy: { startsAt: 'asc' },
      take: 500,
    });
    const sums = await this.database.payment.groupBy({
      by: ['visitId'],
      where: { visitId: { in: visits.map(({ id }) => id) } },
      _sum: { amount: true },
    });
    const paid = new Map(sums.map(({ visitId, _sum }) => [visitId!, _sum.amount!]));
    return visits.map(({ fee, ...visit }) => {
      const held = paid.get(visit.id) ?? new Prisma.Decimal(0);
      return { ...visit, fee: Number(fee), paid: Number(held), left: Number(fee.minus(held)) };
    });
  }

  pay(actor: StaffActor, subject: Subject, input: Pay) {
    return this.database.write(async (tx) => {
      await this.hold(tx, subject);
      const sent = await tx.payment.findUnique({ where: { requestKey: input.requestKey } });
      if (sent)
        return this.same(sent, this.isFor(sent, subject) && sent.amount.equals(input.amount) && !sent.reversesId);

      const left = (await this.due(tx, subject)).minus(await paidOn(tx, subject));
      if (left.lessThan(input.amount)) throw new Problem('more_than_left', 409, undefined, { left: Number(left) });

      const payment = await tx.payment.create({ data: { ...input, ...subject, takenById: actor.id } });
      const after = { amount: input.amount, method: input.method };
      await this.audit.record(tx, actor, { action: 'paid', ...named(subject), after });
      return { id: payment.id };
    });
  }

  /** Takes back one whole payment. */
  async refund(actor: StaffActor, paymentId: number, { note, requestKey }: Refund) {
    if (actor.role === 'RECEPTION' && !(await this.settings.read()).desk_refunds) throw forbidden('refunds_closed');
    return this.database.write(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw notFound();
      const subject = subjectOf(payment);
      await this.hold(tx, subject);
      const sent = await tx.payment.findUnique({ where: { requestKey } });
      if (sent) return this.same(sent, sent.reversesId === paymentId);
      if (payment.reversesId) throw new Problem('is_a_refund', 409);
      if (await tx.payment.count({ where: { reversesId: paymentId } })) throw new Problem('already_refunded', 409);

      const { method } = payment;
      const amount = payment.amount.negated();
      const data = { ...subject, method, amount, note, requestKey, reversesId: paymentId, takenById: actor.id };
      const refund = await tx.payment.create({ data });
      const after = { amount: Number(amount), paymentId, note };
      await this.audit.record(tx, actor, { action: 'refunded', ...named(subject), after });
      return { id: refund.id };
    });
  }

  setFee(actor: StaffActor, visitId: number, { fee, reason, version }: Fee) {
    return this.database.write(async (tx) => {
      await this.hold(tx, { visitId });
      const visit = await tx.visit.findUniqueOrThrow({ where: { id: visitId } });
      if (visit.version !== version) throw outdated();
      const paid = await paidFor(tx, visitId);
      if (paid.greaterThan(fee)) throw new Problem('less_than_paid', 409, undefined, { paid: Number(paid) });
      await tx.visit.update({ where: { id: visitId }, data: { fee, version: { increment: 1 } } });
      const before = { fee: Number(visit.fee) };
      await this.audit.record(tx, actor, {
        action: 'fee_changed',
        type: 'Visit',
        id: visitId,
        before,
        after: { fee, reason },
      });
    });
  }

  async receipt(paymentId: number) {
    const payment = await this.database.payment.findUnique({
      where: { id: paymentId },
      include: {
        takenBy: { select: { name: true } },
        reversals: { select: { id: true } },
        visit: {
          select: {
            id: true,
            startsAt: true,
            type: true,
            fee: true,
            patient: { select: { id: true, fullName: true } },
            doctor: { select: { name: true, title: true } },
          },
        },
        bill: {
          select: { id: true, total: true, insurerShare: true, patient: { select: { id: true, fullName: true } } },
        },
      },
    });
    if (!payment) throw notFound();
    // As it stood at that moment, so an old receipt never changes.
    const { _sum } = await this.database.payment.aggregate({
      where: { ...subjectOf(payment), id: { lte: paymentId } },
      _sum: { amount: true },
    });
    const { reversals, amount, visit, bill, ...rest } = payment;
    const { clinic_name, clinic_address, clinic_phone, print_footer } = await this.settings.read();
    return {
      ...rest,
      amount: Number(amount),
      paidSoFar: Number(_sum.amount),
      refunded: reversals.length > 0,
      visit: visit && { ...visit, fee: Number(visit.fee) },
      bill: bill && { id: bill.id, patient: bill.patient, due: Number(bill.total.minus(bill.insurerShare)) },
      clinic: { clinic_name, clinic_address, clinic_phone, print_footer },
    };
  }

  /** The form sent the same key again: answer with the first result, not a second payment. */
  private same(sent: Payment, matches: boolean): { id: number } {
    if (!matches) throw new Problem('key_used', 409);
    return { id: sent.id };
  }

  private isFor(sent: Payment, subject: Subject): boolean {
    return 'visitId' in subject ? sent.visitId === subject.visitId : sent.billId === subject.billId;
  }

  /** What the patient owes in all. A bill counts only once it is issued, less the insurer's part. */
  private async due(tx: Tx, subject: Subject): Promise<Prisma.Decimal> {
    if ('visitId' in subject) {
      const visit = await tx.visit.findUniqueOrThrow({ where: { id: subject.visitId } });
      if (unpayable.includes(visit.status)) throw new Problem('nothing_to_pay', 409);
      return visit.fee;
    }
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: subject.billId } });
    if (bill.status !== 'ISSUED') throw new Problem('nothing_to_pay', 409);
    return bill.total.minus(bill.insurerShare);
  }

  private async hold(tx: Tx, subject: Subject): Promise<void> {
    const found = 'visitId' in subject ? lock(tx, 'visits', subject.visitId) : lock(tx, 'bills', subject.billId);
    if (!(await found)) throw notFound();
  }
}
