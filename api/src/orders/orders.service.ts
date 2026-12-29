import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { id, optionalText, queryId, text, version } from '../common/input.js';
import { notFound, outdated, Problem } from '../common/problem.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { Prisma, TestOrder } from '../generated/prisma/client.js';
import type { ResultFlag } from '../generated/prisma/enums.js';

export const OrderTests = z
  .object({
    patientId: id,
    testTypeIds: z.array(id).min(1).max(30),
    visitId: id.nullish(),
    admissionId: id.nullish(),
    emergencyId: id.nullish(),
    isUrgent: z.boolean().default(false),
  })
  .refine((value) => [value.visitId, value.admissionId, value.emergencyId].filter(Boolean).length <= 1, {
    message: 'choose_one',
    path: ['visitId'],
  });
export type OrderTests = z.infer<typeof OrderTests>;
export const Result = z.object({
  value: z.number().min(-1_000_000).max(1_000_000).multipleOf(0.001).nullish(),
  report: optionalText(20_000),
  version,
});
export type Result = z.infer<typeof Result>;
export const TestStep = z.object({ version });
export type TestStep = z.infer<typeof TestStep>;
export const CancelTest = z.object({ reason: text(255), version });
export type CancelTest = z.infer<typeof CancelTest>;
export const TestFilter = z.object({
  kind: z.enum(['LAB', 'IMAGING']).optional(),
  patientId: queryId.optional(),
  status: z.enum(['ORDERED', 'TAKEN', 'DONE', 'CANCELLED']).optional(),
});
export type TestFilter = z.infer<typeof TestFilter>;

const person = { select: { id: true, name: true, title: true } } as const;
const shown = {
  id: true,
  isUrgent: true,
  status: true,
  orderedAt: true,
  takenAt: true,
  value: true,
  report: true,
  flag: true,
  doneAt: true,
  readAt: true,
  version: true,
  visitId: true,
  admissionId: true,
  emergencyId: true,
  patient: { select: { id: true, fullName: true, birthDate: true, sex: true } },
  testType: {
    select: {
      id: true,
      kind: true,
      nameAr: true,
      nameEn: true,
      unit: true,
      low: true,
      high: true,
      criticalLow: true,
      criticalHigh: true,
    },
  },
  orderedBy: person,
  doneBy: person,
  readBy: person,
} as const satisfies Prisma.TestOrderSelect;
const number = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));
const plain = ({ value, testType, ...row }: Prisma.TestOrderGetPayload<{ select: typeof shown }>) => ({
  ...row,
  value: number(value),
  testType: {
    ...testType,
    low: number(testType.low),
    high: number(testType.high),
    criticalLow: number(testType.criticalLow),
    criticalHigh: number(testType.criticalHigh),
  },
});

/** Beside its usual range, or so far out that someone must act now. */
export function flagOf(
  value: number,
  { low, high, criticalLow, criticalHigh }: Record<'low' | 'high' | 'criticalLow' | 'criticalHigh', number | null>,
): ResultFlag {
  if ((criticalLow !== null && value <= criticalLow) || (criticalHigh !== null && value >= criticalHigh))
    return 'CRITICAL';
  if (low !== null && value < low) return 'LOW';
  return high !== null && value > high ? 'HIGH' : 'NORMAL';
}

/** Laboratory tests and scans, from the order to the doctor who reads the result. */
@Injectable()
export class OrdersService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /** What the laboratory still has to do, or one patient's results. */
  async list({ kind, patientId, status }: TestFilter) {
    const rows = await this.database.testOrder.findMany({
      where: {
        patientId,
        status: status ?? (patientId ? undefined : { in: ['ORDERED', 'TAKEN'] }),
        testType: kind && { kind },
      },
      select: shown,
      orderBy: patientId ? { orderedAt: 'desc' } : [{ isUrgent: 'desc' }, { orderedAt: 'asc' }],
      take: 200,
    });
    return rows.map(plain);
  }

  /** Results nobody has read. The doctor's own, and every critical one after half an hour. */
  async unread(actor: StaffActor) {
    const rows = await this.database.testOrder.findMany({
      where: {
        status: 'DONE',
        readAt: null,
        OR: [{ orderedById: actor.id }, { flag: 'CRITICAL', doneAt: { lt: new Date(Date.now() - 30 * 60_000) } }],
      },
      select: shown,
      orderBy: { doneAt: 'asc' },
      take: 200,
    });
    const urgency = { CRITICAL: 0, HIGH: 1, LOW: 1, NORMAL: 2 };
    return rows.map(plain).sort((one, two) => urgency[one.flag ?? 'NORMAL'] - urgency[two.flag ?? 'NORMAL']);
  }

  create(actor: StaffActor, { testTypeIds, ...input }: OrderTests) {
    return this.database.write(async (tx) => {
      const patient = await tx.patient.findUnique({ where: { id: input.patientId } });
      if (!patient) throw notFound();
      await this.checkPlace(tx, input);
      const types = await tx.testType.findMany({ where: { id: { in: testTypeIds }, isActive: true } });
      if (types.length !== new Set(testTypeIds).size)
        throw new Problem('check_fields', 422, { testTypeIds: 'not_offered' });
      const ids: number[] = [];
      for (const { id: testTypeId, price } of types) {
        const order = await tx.testOrder.create({ data: { ...input, testTypeId, price, orderedById: actor.id } });
        ids.push(order.id);
        const after = { testTypeId, isUrgent: input.isUrgent };
        await this.audit.record(tx, actor, { action: 'test_ordered', type: 'TestOrder', id: order.id, after });
      }
      return { ids };
    });
  }

  take(actor: StaffActor, orderId: number, { version: seen }: TestStep): Promise<void> {
    return this.change(actor, orderId, seen, 'test_taken', (order) => {
      if (order.status !== 'ORDERED') throw new Problem('wrong_step', 409);
      return { status: 'TAKEN', takenAt: new Date() };
    });
  }

  /** A corrected result must be read again. */
  finish(actor: StaffActor, orderId: number, { value, report, version: seen }: Result): Promise<void> {
    return this.change(actor, orderId, seen, 'test_done', async (order, tx) => {
      if (order.status === 'CANCELLED') throw new Problem('wrong_step', 409);
      const type = await tx.testType.findUniqueOrThrow({ where: { id: order.testTypeId } });
      const isMeasured = type.kind === 'LAB' && type.unit !== null;
      if (isMeasured && value == null) throw new Problem('check_fields', 422, { value: 'needed' });
      if (!isMeasured && !report) throw new Problem('check_fields', 422, { report: 'needed' });
      const [low, high] = [number(type.low), number(type.high)];
      const limits = { low, high, criticalLow: number(type.criticalLow), criticalHigh: number(type.criticalHigh) };
      const now = new Date();
      return {
        status: 'DONE',
        value: value ?? null,
        report,
        flag: value == null ? null : flagOf(value, limits),
        takenAt: order.takenAt ?? now,
        doneAt: now,
        doneById: actor.id,
        readAt: null,
        readById: null,
      };
    });
  }

  read(actor: StaffActor, orderId: number, { version: seen }: TestStep): Promise<void> {
    return this.change(actor, orderId, seen, 'test_read', (order) => {
      if (order.status !== 'DONE' || order.readAt) throw new Problem('wrong_step', 409);
      return { readAt: new Date(), readById: actor.id };
    });
  }

  cancel(actor: StaffActor, orderId: number, { reason, version: seen }: CancelTest): Promise<void> {
    return this.change(actor, orderId, seen, 'test_cancelled', (order) => {
      if (order.status === 'DONE' || order.status === 'CANCELLED') throw new Problem('wrong_step', 409);
      return { status: 'CANCELLED', report: reason };
    });
  }

  /** A test belongs to the visit, stay or emergency of the same patient, while that is open. */
  private async checkPlace(tx: Tx, { patientId, admissionId, emergencyId, visitId }: Omit<OrderTests, 'testTypeIds'>) {
    if (admissionId && !(await tx.admission.count({ where: { id: admissionId, openPatientId: patientId } })))
      throw new Problem('check_fields', 422, { admissionId: 'not_admitted' });
    const where = { id: emergencyId ?? 0, patientId, status: { not: 'CLOSED' as const } };
    if (emergencyId && !(await tx.emergencyCase.count({ where })))
      throw new Problem('check_fields', 422, { emergencyId: 'wrong_step' });
    if (visitId && !(await tx.visit.count({ where: { id: visitId, patientId } }))) throw notFound();
  }

  private change(
    actor: StaffActor,
    orderId: number,
    seen: number,
    action: string,
    work: (
      order: TestOrder,
      tx: Tx,
    ) => Prisma.TestOrderUncheckedUpdateInput | Promise<Prisma.TestOrderUncheckedUpdateInput>,
  ): Promise<void> {
    return this.database.write(async (tx) => {
      if (!(await lock(tx, 'test_orders', orderId))) throw notFound();
      const order = await tx.testOrder.findUniqueOrThrow({ where: { id: orderId } });
      if (order.version !== seen) throw outdated();
      const data = await work(order, tx);
      await tx.testOrder.update({ where: { id: orderId }, data: { ...data, version: { increment: 1 } } });
      const before = { status: order.status, value: number(order.value), flag: order.flag };
      const { status, value, flag } = data;
      const after = { status, value, flag };
      const isPlain = action === 'test_read';
      await this.audit.record(tx, actor, {
        action,
        type: 'TestOrder',
        id: orderId,
        ...(!isPlain && { before, after }),
      });
    });
  }
}
