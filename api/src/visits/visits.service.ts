import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { Actor, GuardianActor, StaffActor } from '../auth/actor.js';
import { dayBounds, localDay } from '../common/clock.js';
import { forbidden, notFound, outdated, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, lock, type Tx } from '../database/database.service.js';
import type { Prisma, Visit } from '../generated/prisma/client.js';
import { paidFor } from '../money/payments.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { QueueService } from './queue.service.js';
import { active, ScheduleService } from './schedule.service.js';
import { steps } from './steps.js';
import type { Booking, DayFilter, Move, MoveAll, Step, WalkIn } from './visits.schemas.js';

const shown = {
  id: true,
  type: true,
  status: true,
  isWalkIn: true,
  startsAt: true,
  endsAt: true,
  note: true,
  queueNumber: true,
  checkedInAt: true,
  calledAt: true,
  completedAt: true,
  cancelReason: true,
  version: true,
  patient: { select: { id: true, fullName: true, birthDate: true, sex: true } },
  doctor: { select: { id: true, name: true, title: true } },
  measurement: { select: { id: true } },
  department: { select: { id: true, nameAr: true, nameEn: true } },
  service: { select: { id: true, nameAr: true, nameEn: true } },
} as const satisfies Prisma.VisitSelect;

/** A family may check in at the entrance this long before its time. Earlier, it would pass those who are booked sooner. */
export const earliest = 60 * 60_000;

/** A time with a doctor. An extra patient, like a walk-in, takes none of the booked times. */
type Slot = Pick<Visit, 'patientId' | 'doctorId' | 'startsAt' | 'endsAt' | 'isWalkIn'>;

/** A service keeps its own length. Any other visit takes one slot of the doctor. */
const lengthOf = ({ serviceId, startsAt, endsAt }: Visit) =>
  serviceId ? (endsAt.getTime() - startsAt.getTime()) / 60_000 : undefined;

@Injectable()
export class VisitsService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly schedule: ScheduleService,
    private readonly queue: QueueService,
  ) {}

  /** One clinic day, in the order patients come. */
  day({ day, doctorId, departmentId }: DayFilter) {
    const { from, to } = dayBounds(day ?? this.today(), this.config.timezone);
    return this.database.visit.findMany({
      where: { doctorId, departmentId, startsAt: { gte: from, lt: to } },
      select: shown,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
  }

  requests() {
    return this.database.visit.findMany({
      where: { status: 'REQUESTED' },
      select: shown,
      orderBy: { startsAt: 'asc' },
      take: 100,
    });
  }

  ofPatient(patientId: number) {
    return this.database.visit.findMany({
      where: { patientId },
      select: shown,
      orderBy: { startsAt: 'desc' },
      take: 50,
    });
  }

  async one(id: number) {
    const visit = await this.database.visit.findUnique({ where: { id }, select: shown });
    if (!visit) throw notFound();
    return visit;
  }

  /** Booked by staff, or requested by a guardian who must be linked to the patient. */
  async book(actor: Actor, { fee, isExtra, ...input }: Booking) {
    const byStaff = actor.kind === 'staff';
    const isWalkIn = byStaff && isExtra === true;
    const plan = await this.planOf(input);
    const amount = byStaff && fee !== undefined ? fee : plan.fee;
    return this.database.write(async (tx) => {
      const endsAt = await this.place(tx, { ...input, isWalkIn }, undefined, plan.minutes);
      const origin = byStaff ? { createdById: actor.id } : { requestedById: actor.id, status: 'REQUESTED' as const };
      const visit = await tx.visit.create({
        data: { ...input, ...plan.place, ...origin, isWalkIn, endsAt, fee: amount },
      });
      const { patientId, doctorId, startsAt, type } = input;
      const after = { patientId, doctorId, startsAt, type, ...(isWalkIn && { isExtra }) };
      await this.audit.record(tx, actor, {
        action: byStaff ? 'booked' : 'requested',
        type: 'Visit',
        id: visit.id,
        after,
      });
      return { id: visit.id };
    });
  }

  /** Someone at the door: no appointment time is used, and they join the queue now. */
  async walkIn(actor: Actor, { fee, ...input }: WalkIn) {
    const byStaff = actor.kind === 'staff';
    const plan = await this.planOf(input);
    const amount = byStaff && fee !== undefined ? fee : plan.fee;
    const result = await this.database.write(async (tx) => {
      await this.schedule.checkDoctor(tx, input.doctorId);
      await this.lockPatient(tx, input.patientId);
      await this.refuseIfWaiting(tx, input.patientId);
      if (!byStaff && (await this.bookedToday(tx, input.patientId))) throw new Problem('patient_has_visit', 409);
      const now = new Date();
      const visit = await tx.visit.create({
        data: {
          ...input,
          ...plan.place,
          fee: amount,
          isWalkIn: true,
          status: 'CHECKED_IN',
          startsAt: now,
          endsAt: new Date(now.getTime() + (plan.minutes ?? 15) * 60_000),
          checkedInAt: now,
          ...(byStaff ? { createdById: actor.id } : { requestedById: actor.id }),
          ...(await this.nextNumber(tx)),
        },
      });
      const after = { patientId: input.patientId, doctorId: input.doctorId, queueNumber: visit.queueNumber };
      await this.audit.record(tx, actor, {
        action: byStaff ? 'walked_in' : 'gate_turn',
        type: 'Visit',
        id: visit.id,
        after,
      });
      return { id: visit.id, queueNumber: visit.queueNumber };
    });
    this.queue.changed();
    return result;
  }

  move(actor: StaffActor, id: number, input: Move) {
    return this.database.write(async (tx) => {
      const visit = await this.find(tx, id);
      if (visit.status !== 'REQUESTED' && visit.status !== 'SCHEDULED') throw new Problem('wrong_step', 409);
      const target = {
        patientId: visit.patientId,
        doctorId: input.doctorId ?? visit.doctorId,
        startsAt: input.startsAt,
        isWalkIn: visit.isWalkIn,
      };
      const data = {
        doctorId: target.doctorId,
        startsAt: target.startsAt,
        endsAt: await this.place(tx, target, id, lengthOf(visit)),
      };
      await this.save(tx, visit, input.version, data);
      await tx.message.updateMany({ where: { visitId: id, status: 'WAITING' }, data: { status: 'CANCELLED' } });
      await this.audit.record(tx, actor, { action: 'moved', type: 'Visit', id, before: visit, after: data });
    });
  }

  /** The times are compared only after all have moved, so one family may take the time another leaves. */
  async moveAll(actor: StaffActor, { moves }: MoveAll): Promise<void> {
    await this.database.write(async (tx) => {
      const seen = await tx.visit.findMany({ where: { id: { in: moves.map(({ visitId }) => visitId) } } });
      if (seen.length !== moves.length) throw notFound();
      const inOrder = (ids: number[]) => [...new Set(ids)].toSorted((one, two) => one - two);
      for (const id of inOrder(seen.map(({ doctorId }) => doctorId))) await lock(tx, 'users', id);
      for (const id of inOrder(seen.map(({ patientId }) => patientId))) await this.lockPatient(tx, id);

      const zone = this.config.timezone;
      const moved: (Slot & { id: number })[] = [];
      for (const { visitId, startsAt, version } of moves) {
        const visit = await this.find(tx, visitId);
        if (visit.status !== 'SCHEDULED') throw new Problem('wrong_step', 409);
        if (localDay(visit.startsAt, zone) !== localDay(startsAt, zone)) throw new Problem('another_day', 409);
        const data = { startsAt, endsAt: await this.schedule.endOf(tx, visit.doctorId, startsAt, lengthOf(visit)) };
        await this.save(tx, visit, version, data);
        await tx.message.updateMany({ where: { visitId, status: 'WAITING' }, data: { status: 'CANCELLED' } });
        await this.audit.record(tx, actor, { action: 'moved', type: 'Visit', id: visitId, before: visit, after: data });
        moved.push({ ...visit, ...data });
      }
      for (const visit of moved) await this.refuseClash(tx, visit, visit.id);
    });
    this.queue.changed();
  }

  /** The family says at the entrance that the patient is here. Said twice, it is still one arrival. */
  async arrive(actor: GuardianActor, patientId: number): Promise<number> {
    const id = await this.database.write(async (tx) => {
      const waiting = { patientId, status: { in: ['CHECKED_IN' as const, 'WITH_DOCTOR' as const] } };
      const seen = await this.bookedToday(tx, patientId);
      if (seen) await lock(tx, 'users', seen.doctorId);
      await this.lockPatient(tx, patientId);
      const here = await tx.visit.findFirst({ where: waiting, select: { id: true } });
      if (here) return here.id;
      if (!seen) throw new Problem('no_visit_today', 409);
      await lock(tx, 'visits', seen.id);
      const visit = await this.find(tx, seen.id);
      if (visit.status !== 'SCHEDULED') throw outdated();
      const now = new Date();
      if (visit.startsAt.getTime() - now.getTime() > earliest) throw new Problem('gate_too_early', 409);
      const number = visit.queueNumber ? {} : await this.nextNumber(tx);
      await this.save(tx, visit, visit.version, { status: 'CHECKED_IN', checkedInAt: now, ...number });
      await this.audit.record(tx, actor, {
        action: 'gate_arrival',
        type: 'Visit',
        id: visit.id,
        before: { status: visit.status },
        after: { status: 'CHECKED_IN' },
      });
      return visit.id;
    });
    this.queue.changed();
    return id;
  }

  /** Moves a visit along its allowed path. */
  async step(actor: StaffActor, id: number, { to, reason, version }: Step): Promise<void> {
    const forDesk = to === 'SCHEDULED' || to === 'CANCELLED' || to === 'NO_SHOW';
    if (!actor.can.has('visit.write') && (forDesk || !actor.can.has('visit.call'))) throw forbidden();

    await this.database.write(async (tx) => {
      const seen = await this.find(tx, id);
      await lock(tx, 'users', seen.doctorId);
      await this.lockPatient(tx, seen.patientId);
      await lock(tx, 'visits', id);
      const visit = await this.find(tx, id);
      if (!steps[visit.status].includes(to))
        throw new Problem('wrong_step', 409, undefined, { from: visit.status, to });
      const data = await this.enter(tx, actor, visit, to, reason);
      await this.save(tx, visit, version, { status: to, ...data });
      await this.audit.record(tx, actor, {
        action: 'step',
        type: 'Visit',
        id,
        before: { status: visit.status },
        after: { status: to, ...(reason ? { reason } : {}) },
      });
    });
    this.queue.changed();
  }

  /** A parent may cancel a visit that has not begun, from the portal. */
  cancelByParent(actor: GuardianActor, id: number): Promise<void> {
    return this.database.write(async (tx) => {
      await lock(tx, 'visits', id);
      const visit = await this.find(tx, id);
      const isComing = (visit.status === 'REQUESTED' || visit.status === 'SCHEDULED') && visit.startsAt > new Date();
      if (!isComing) throw new Problem('wrong_step', 409);
      if ((await paidFor(tx, id)).greaterThan(0)) throw new Problem('refund_first', 409);
      const data = { status: 'CANCELLED' as const, cancelledAt: new Date(), cancelReason: 'Cancelled by the parent' };
      await this.save(tx, visit, visit.version, data);
      await tx.message.updateMany({ where: { visitId: id, status: 'WAITING' }, data: { status: 'CANCELLED' } });
      await this.audit.record(tx, actor, {
        action: 'step',
        type: 'Visit',
        id,
        before: { status: visit.status },
        after: data,
      });
    });
  }

  /** What else changes when a visit enters a state, and what that state demands. */
  private async enter(
    tx: Tx,
    actor: StaffActor,
    visit: Visit,
    to: Step['to'],
    reason?: string,
  ): Promise<Prisma.VisitUncheckedUpdateManyInput> {
    const now = new Date();
    switch (to) {
      case 'SCHEDULED':
        if (visit.startsAt <= now) throw new Problem('time_has_passed', 409);
        return {};
      case 'CHECKED_IN':
        if (visit.status === 'WITH_DOCTOR') return { calledAt: null };
        if (localDay(visit.startsAt, this.config.timezone) !== this.today()) throw new Problem('not_today', 409);
        await this.refuseIfWaiting(tx, visit.patientId);
        return { checkedInAt: now, ...(visit.queueNumber ? {} : await this.nextNumber(tx)) };
      case 'WITH_DOCTOR':
        if (await tx.visit.count({ where: { doctorId: visit.doctorId, status: 'WITH_DOCTOR' } })) {
          throw new Problem('doctor_busy', 409);
        }
        return { calledAt: now };
      case 'COMPLETED':
        return { completedAt: now };
      case 'NO_SHOW':
        if (visit.startsAt > now) throw new Problem('not_started_yet', 409);
        return {};
      case 'CANCELLED':
        if (!reason) throw new Problem('check_fields', 422, { reason: 'needed' });
        if ((await paidFor(tx, visit.id)).greaterThan(0)) throw new Problem('refund_first', 409);
        await tx.message.updateMany({ where: { visitId: visit.id, status: 'WAITING' }, data: { status: 'CANCELLED' } });
        return { cancelledAt: now, cancelledById: actor.id, cancelReason: reason };
    }
  }

  /**
   * Checks that doctor and patient are both free. Both rows are held first, always in
   * this order, so of many bookings at once only the first finds the time free.
   */
  private async place(tx: Tx, input: Omit<Slot, 'endsAt'>, self?: number, minutes?: number): Promise<Date> {
    await lock(tx, 'users', input.doctorId);
    await this.lockPatient(tx, input.patientId);
    await this.schedule.checkDoctor(tx, input.doctorId);
    const endsAt = await this.schedule.endOf(tx, input.doctorId, input.startsAt, minutes);
    await this.refuseClash(tx, { ...input, endsAt }, self);
    return endsAt;
  }

  /** A service sets the price, the length and the department. Without one, the doctor's department counts. */
  private async planOf({
    serviceId,
    departmentId,
    doctorId,
  }: Pick<Booking, 'serviceId' | 'departmentId' | 'doctorId'>) {
    const [service, doctor, { visit_fee }] = await Promise.all([
      serviceId ? this.database.service.findUnique({ where: { id: serviceId } }) : null,
      this.database.user.findUnique({ where: { id: doctorId }, select: { departmentId: true } }),
      this.settings.read(),
    ]);
    const isElsewhere = service?.departmentId && doctor?.departmentId && service.departmentId !== doctor.departmentId;
    if (serviceId && (!service?.isActive || isElsewhere))
      throw new Problem('check_fields', 422, { serviceId: 'not_offered' });
    const place = departmentId ?? service?.departmentId ?? doctor?.departmentId ?? null;
    if (departmentId && !(await this.database.department.count({ where: { id: departmentId, isActive: true } })))
      throw new Problem('check_fields', 422, { departmentId: 'wrong_department' });
    return {
      fee: service ? Number(service.price) : visit_fee,
      minutes: service?.minutes,
      place: { serviceId: service?.id ?? null, departmentId: place },
    };
  }

  /** An extra patient shares the doctor's time with a booked one, but never with another extra. */
  private async refuseClash(
    tx: Tx,
    { patientId, doctorId, startsAt, endsAt, isWalkIn }: Slot,
    self?: number,
  ): Promise<void> {
    const clash = await tx.visit.findFirst({
      where: {
        id: { not: self },
        status: { in: active },
        startsAt: { lt: endsAt, gt: new Date(startsAt.getTime() - 24 * 3_600_000) },
        endsAt: { gt: startsAt },
        OR: [
          { doctorId, isWalkIn, ...(isWalkIn && { status: 'SCHEDULED' }) },
          { patientId, OR: [{ isWalkIn: false }, { status: 'SCHEDULED' }] },
        ],
      },
      select: { patientId: true, doctorId: true },
    });
    const isOwn = isWalkIn && clash?.patientId === patientId;
    if (!clash && (await this.schedule.operations(tx, doctorId, startsAt, endsAt)).length)
      throw new Problem('time_taken', 409);
    if (clash) throw new Problem(clash.doctorId === doctorId && !isOwn ? 'time_taken' : 'patient_has_visit', 409);
  }

  private async lockPatient(tx: Tx, id: number): Promise<void> {
    if (!(await lock(tx, 'patients', id))) throw notFound();
    const patient = await tx.patient.findUniqueOrThrow({ where: { id }, select: { archivedAt: true } });
    if (patient.archivedAt) throw new Problem('patient_archived', 409);
  }

  private bookedToday(tx: Tx, patientId: number): Promise<Visit | null> {
    const { from, to } = dayBounds(this.today(), this.config.timezone);
    return tx.visit.findFirst({
      where: { patientId, status: 'SCHEDULED', startsAt: { gte: from, lt: to } },
      orderBy: { startsAt: 'asc' },
    });
  }

  private async refuseIfWaiting(tx: Tx, patientId: number): Promise<void> {
    if (await tx.visit.count({ where: { patientId, status: { in: ['CHECKED_IN', 'WITH_DOCTOR'] } } })) {
      throw new Problem('already_waiting', 409);
    }
  }

  /** One counter row a day. Changing it holds it, so two arrivals never share a number. */
  private async nextNumber(tx: Tx): Promise<{ queueDate: Date; queueNumber: number }> {
    const queueDate = new Date(this.today());
    await tx.$executeRaw`INSERT INTO queue_days (day, last_number) VALUES (${queueDate}, 1) ON DUPLICATE KEY UPDATE last_number = last_number + 1`;
    const { lastNumber } = await tx.queueDay.findUniqueOrThrow({ where: { day: queueDate } });
    return { queueDate, queueNumber: lastNumber };
  }

  private async save(tx: Tx, visit: Visit, version: number, data: Prisma.VisitUncheckedUpdateManyInput): Promise<void> {
    const saved = await tx.visit.updateMany({
      where: { id: visit.id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (!saved.count) throw outdated();
  }

  private async find(tx: Tx, id: number): Promise<Visit> {
    const visit = await tx.visit.findUnique({ where: { id } });
    if (!visit) throw notFound();
    return visit;
  }

  private today = (): string => localDay(new Date(), this.config.timezone);
}
