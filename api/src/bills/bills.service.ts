import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { daysBetween, localDay } from '../common/clock.js';
import { day, id, queryId, text, version } from '../common/input.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import { type Bill, type BillLine, Prisma } from '../generated/prisma/client.js';
import { paidOn } from '../money/payments.service.js';

const money = z.number().min(0).max(10_000_000).multipleOf(0.01);
export const BillInput = z.object({ patientId: id, admissionId: id.nullish(), policyId: id.nullish() });
export type BillInput = z.infer<typeof BillInput>;
export const LineInput = z.object({
  title: text(200),
  quantity: z.number().int().min(1).max(1000).default(1),
  price: money,
});
export type LineInput = z.infer<typeof LineInput>;
export const IssueInput = z.object({ policyId: id.nullish(), version });
export type IssueInput = z.infer<typeof IssueInput>;
export const VoidBill = z.object({ reason: text(255), version });
export type VoidBill = z.infer<typeof VoidBill>;
export const ClaimInput = z
  .object({ claim: z.enum(['SENT', 'PAID', 'REFUSED']), note: text(255).nullish(), version })
  .refine(({ claim, note }) => claim !== 'REFUSED' || note, { message: 'needed', path: ['note'] });
export type ClaimInput = z.infer<typeof ClaimInput>;
export const BillFilter = z.object({
  status: z.enum(['OPEN', 'ISSUED', 'VOIDED']).optional(),
  claim: z.enum(['NONE', 'SENT', 'PAID', 'REFUSED']).optional(),
  patientId: queryId.optional(),
  before: queryId.optional(),
});
export type BillFilter = z.infer<typeof BillFilter>;
export const PolicyInput = z.object({
  insurerId: id,
  memberNumber: text(50),
  percent: z.number().min(0.01).max(100).multipleOf(0.01),
  billLimit: z.number().positive().max(10_000_000).multipleOf(0.01).nullish(),
  endsOn: day,
});
export type PolicyInput = z.infer<typeof PolicyInput>;

type Line = Pick<BillLine, 'kind' | 'title' | 'quantity' | 'price' | 'source'> & { id?: number };
const zero = new Prisma.Decimal(0);
const totalOf = (lines: Line[]) => lines.reduce((sum, { quantity, price }) => sum.plus(price.times(quantity)), zero);

/** The insurer pays its part of the total, up to the limit of the policy. */
export function shareOf(
  total: Prisma.Decimal,
  policy?: { percent: Prisma.Decimal; billLimit: Prisma.Decimal | null } | null,
) {
  if (!policy) return zero;
  const part = total.times(policy.percent).dividedBy(100).toDecimalPlaces(2);
  return policy.billLimit && part.greaterThan(policy.billLimit) ? policy.billLimit : part;
}

/**
 * Nights are counted as a hotel does: each midnight in a bed is one night at that bed's price.
 * A stay that saw no midnight still counts as one.
 */
export function nightsOf(stays: { id: number; startsAt: Date; endsAt: Date }[], zone: string): Map<number, number> {
  const nights = new Map(
    stays.map(({ id: stayId, startsAt, endsAt }) => {
      const [from, to] = [startsAt, endsAt].map((at) => new Date(localDay(at, zone)));
      return [stayId, Math.max(0, daysBetween(from, to))];
    }),
  );
  const last = stays.at(-1);
  if (last && ![...nights.values()].some(Boolean)) nights.set(last.id, 1);
  return nights;
}

/** One paper for a stay: beds, surgeries, tests and anything added by hand. */
@Injectable()
export class BillsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async list({ status, claim, patientId, before }: BillFilter) {
    const rows = await this.database.bill.findMany({
      where: { status, claim, patientId, id: { lt: before }, ...(claim && { insurerShare: { gt: 0 } }) },
      include: {
        patient: { select: { id: true, fullName: true } },
        policy: { select: { insurer: { select: { name: true } } } },
      },
      orderBy: { id: 'desc' },
      take: 50,
    });
    const sums = await this.database.payment.groupBy({
      by: ['billId'],
      where: { billId: { in: rows.map((row) => row.id) } },
      _sum: { amount: true },
    });
    const paid = new Map(sums.map(({ billId, _sum }) => [billId!, _sum.amount ?? zero]));
    return rows.map(({ total, insurerShare, policy, createdById: _, ...row }) => {
      const held = paid.get(row.id) ?? zero;
      return {
        ...row,
        insurer: policy?.insurer.name ?? null,
        total: Number(total),
        insurerShare: Number(insurerShare),
        paid: Number(held),
        left: row.status === 'ISSUED' ? Number(total.minus(insurerShare).minus(held)) : 0,
      };
    });
  }

  /** An open bill is worked out again each time, so it always shows the stay as it is now. */
  async one(billId: number) {
    const bill = await this.database.bill.findUnique({
      where: { id: billId },
      include: {
        patient: { select: { id: true, fullName: true } },
        admission: { select: { id: true, status: true, admittedAt: true, endedAt: true } },
        policy: { include: { insurer: { select: { id: true, name: true } } } },
        lines: { orderBy: { id: 'asc' } },
        payments: { include: { takenBy: { select: { name: true } } }, orderBy: { id: 'asc' } },
      },
    });
    if (!bill) throw notFound();
    const { lines: stored, payments, policy, createdById: _, ...rest } = bill;
    const isOpen = bill.status === 'OPEN';
    const lines: Line[] = isOpen ? [...(await this.collect(this.database, bill)), ...stored] : stored;
    const total = isOpen ? totalOf(lines) : bill.total;
    const share = isOpen ? shareOf(total, policy) : bill.insurerShare;
    const paid = payments.reduce((sum, { amount }) => sum.plus(amount), zero);
    const refunded = new Set(payments.map(({ reversesId }) => reversesId));
    return {
      ...rest,
      policy: policy && {
        ...policy,
        percent: Number(policy.percent),
        billLimit: policy.billLimit && Number(policy.billLimit),
      },
      lines: lines.map(({ id: lineId, kind, title, quantity, price }) => ({
        id: lineId ?? null,
        kind,
        title,
        quantity,
        price: Number(price),
        sum: Number(price.times(quantity)),
      })),
      total: Number(total),
      insurerShare: Number(share),
      paid: Number(paid),
      left: Number(total.minus(share).minus(paid)),
      payments: payments.map((row) => ({ ...row, amount: Number(row.amount), refunded: refunded.has(row.id) })),
    };
  }

  create(actor: StaffActor, input: BillInput) {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'patients', input.patientId))) throw notFound();
      if (input.admissionId) {
        const admission = await tx.admission.findUnique({ where: { id: input.admissionId }, include: { bill: true } });
        if (admission?.patientId !== input.patientId || !admission.admittedAt)
          throw new Problem('check_fields', 422, { admissionId: 'not_admitted' });
        if (admission.bill) return { id: admission.bill.id };
      }
      if (input.policyId) await this.checkPolicy(tx, input.policyId, input.patientId);
      const bill = await tx.bill.create({ data: { ...input, createdById: actor.id } });
      await this.record(tx, actor, 'created', bill.id, input);
      return { id: bill.id };
    });
  }

  addLine(actor: StaffActor, billId: number, input: LineInput) {
    return this.database.write(async (tx) => {
      const bill = await this.hold(tx, billId);
      if (bill.status !== 'OPEN') throw new Problem('bill_closed', 409);
      const line = await tx.billLine.create({ data: { ...input, billId, kind: 'OTHER' } });
      await this.record(tx, actor, 'line_added', billId, input);
      return { id: line.id };
    });
  }

  removeLine(actor: StaffActor, billId: number, lineId: number): Promise<void> {
    return this.database.write(async (tx) => {
      const bill = await this.hold(tx, billId);
      if (bill.status !== 'OPEN') throw new Problem('bill_closed', 409);
      const line = await tx.billLine.findFirst({ where: { id: lineId, billId } });
      if (!line) throw notFound();
      await tx.billLine.delete({ where: { id: lineId } });
      await this.record(tx, actor, 'line_removed', billId, { title: line.title, price: Number(line.price) });
    });
  }

  /** Fixes the lines and the sums. From here on only payments and the claim change. */
  issue(actor: StaffActor, billId: number, { policyId, version: seen }: IssueInput): Promise<void> {
    return this.database.write(async (tx) => {
      const bill = await this.hold(tx, billId, seen);
      if (bill.status !== 'OPEN') throw new Problem('bill_closed', 409);
      await lock(tx, 'patients', bill.patientId);
      if (bill.admissionId && !(await tx.admission.count({ where: { id: bill.admissionId, status: 'DISCHARGED' } })))
        throw new Problem('still_admitted', 409);
      const chosen = policyId === undefined ? bill.policyId : policyId;
      const policy = chosen ? await this.checkPolicy(tx, chosen, bill.patientId) : null;
      const lines = await this.collect(tx, bill);
      await tx.billLine.createMany({ data: lines.map((line) => ({ ...line, billId })) });
      const total = totalOf(await tx.billLine.findMany({ where: { billId } }));
      if (total.isZero()) throw new Problem('nothing_to_pay', 409);
      const insurerShare = shareOf(total, policy);
      await this.save(tx, billId, { status: 'ISSUED', policyId: chosen, total, insurerShare, issuedAt: new Date() });
      await this.record(tx, actor, 'bill_issued', billId, { total: Number(total), insurerShare: Number(insurerShare) });
    });
  }

  /** Its lines are free again, so a corrected bill can be made. */
  void(actor: StaffActor, billId: number, { reason, version: seen }: VoidBill): Promise<void> {
    return this.database.write(async (tx) => {
      const bill = await this.hold(tx, billId, seen);
      if (bill.status === 'VOIDED' || bill.claim === 'PAID') throw new Problem('bill_closed', 409);
      if ((await paidOn(tx, { billId })).greaterThan(0)) throw new Problem('refund_first', 409);
      await tx.billLine.updateMany({ where: { billId }, data: { source: null } });
      await this.save(tx, billId, { status: 'VOIDED', admissionId: null, claimNote: reason });
      await this.record(tx, actor, 'bill_voided', billId, { reason, admissionId: bill.admissionId });
    });
  }

  /** Money from the insurer is written as income. When it refuses, the patient owes the whole bill. */
  claim(actor: StaffActor, billId: number, { claim, note, version: seen }: ClaimInput): Promise<void> {
    return this.database.write(async (tx) => {
      const bill = await this.hold(tx, billId, seen);
      const isNext = claim === 'SENT' ? bill.claim === 'NONE' : bill.claim === 'SENT';
      if (bill.status !== 'ISSUED' || bill.insurerShare.isZero() || !isNext) throw new Problem('wrong_step', 409);
      if (claim === 'PAID') {
        const { insurer } = await tx.policy.findUniqueOrThrow({
          where: { id: bill.policyId! },
          select: { insurer: { select: { name: true } } },
        });
        await tx.ledgerEntry.create({
          data: {
            type: 'INCOME',
            title: `${insurer.name} #${billId}`,
            amount: bill.insurerShare,
            entryDate: new Date(localDay(new Date(), this.config.timezone)),
            createdById: actor.id,
          },
        });
      }
      await this.save(tx, billId, { claim, claimNote: note, ...(claim === 'REFUSED' && { insurerShare: 0 }) });
      await this.record(tx, actor, 'claim_changed', billId, { claim, note });
    });
  }

  policies(patientId: number) {
    return this.database.policy
      .findMany({ where: { patientId }, include: { insurer: true }, orderBy: { endsOn: 'desc' } })
      .then((rows) =>
        rows.map((row) => ({
          ...row,
          percent: Number(row.percent),
          billLimit: row.billLimit && Number(row.billLimit),
        })),
      );
  }

  addPolicy(actor: StaffActor, patientId: number, input: PolicyInput) {
    return this.database.write(async (tx) => {
      if (!(await tx.patient.count({ where: { id: patientId } }))) throw notFound();
      if (!(await tx.insurer.count({ where: { id: input.insurerId, isActive: true } })))
        throw new Problem('check_fields', 422, { insurerId: 'not_available' });
      if (await tx.policy.count({ where: { patientId, insurerId: input.insurerId, memberNumber: input.memberNumber } }))
        throw new Problem('check_fields', 422, { memberNumber: 'in_use' });
      const policy = await tx.policy.create({ data: { ...input, patientId } });
      await this.audit.record(tx, actor, { action: 'policy_added', type: 'Patient', id: patientId, after: input });
      return { id: policy.id };
    });
  }

  /** What the patient used and no other bill has charged. */
  private async collect(tx: Tx, bill: Pick<Bill, 'patientId' | 'admissionId'>): Promise<Line[]> {
    const { patientId, admissionId } = bill;
    const zone = this.config.timezone;
    const lines: Line[] = [];
    if (admissionId) {
      const stays = await tx.bedStay.findMany({
        where: { admissionId, status: { in: ['OCCUPIED', 'ENDED'] } },
        include: { bed: { select: { label: true, room: { select: { name: true } } } } },
        orderBy: { id: 'asc' },
      });
      const now = new Date();
      const nights = nightsOf(
        stays.map((stay) => ({ ...stay, endsAt: stay.status === 'OCCUPIED' ? now : stay.endsAt })),
        zone,
      );
      for (const { id: stayId, bed, nightPrice } of stays) {
        const quantity = nights.get(stayId)!;
        if (quantity)
          lines.push({
            kind: 'BED',
            title: `${bed.room.name} / ${bed.label}`,
            quantity,
            price: nightPrice,
            source: `stay:${stayId}`,
          });
      }
    }
    const [surgeries, tests] = await Promise.all([
      tx.surgery.findMany({
        where: { patientId, admissionId, status: { in: ['RECOVERY', 'COMPLETED'] } },
        select: { id: true, price: true, procedure: { select: { nameAr: true } } },
        orderBy: { id: 'asc' },
      }),
      tx.testOrder.findMany({
        where: { patientId, admissionId, status: 'DONE' },
        select: { id: true, price: true, testType: { select: { nameAr: true } } },
        orderBy: { id: 'asc' },
      }),
    ]);
    for (const { id: surgeryId, price, procedure } of surgeries)
      lines.push({ kind: 'SURGERY', title: procedure.nameAr, quantity: 1, price, source: `surgery:${surgeryId}` });
    for (const { id: testId, price, testType } of tests)
      lines.push({ kind: 'TEST', title: testType.nameAr, quantity: 1, price, source: `test:${testId}` });
    const known = await tx.billLine.findMany({
      where: { source: { in: lines.map(({ source }) => source!) } },
      select: { source: true },
    });
    const charged = new Set(known.map(({ source }) => source));
    return lines.filter(({ source }) => !charged.has(source));
  }

  private async checkPolicy(tx: Tx, policyId: number, patientId: number) {
    const policy = await tx.policy.findUnique({ where: { id: policyId } });
    const today = new Date(localDay(new Date(), this.config.timezone));
    if (policy?.patientId !== patientId || policy.endsOn < today)
      throw new Problem('check_fields', 422, { policyId: 'policy_ended' });
    return policy;
  }

  private async hold(tx: Tx, billId: number, seen?: number): Promise<Bill> {
    if (!(await lock(tx, 'bills', billId))) throw notFound();
    const bill = await tx.bill.findUniqueOrThrow({ where: { id: billId } });
    if (seen !== undefined && bill.version !== seen) throw outdated();
    return bill;
  }
  private async save(tx: Tx, billId: number, data: Prisma.BillUncheckedUpdateInput): Promise<void> {
    await tx.bill.update({ where: { id: billId }, data: { ...data, version: { increment: 1 } } });
  }
  private record = (tx: Tx, actor: StaffActor, action: string, billId: number, after: Record<string, unknown>) =>
    this.audit.record(tx, actor, { action, type: 'Bill', id: billId, after });
}
