import { Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { StaffActor } from '../auth/actor.js';
import { dayBounds, localDay, localMinute, momentAt, weekday } from '../common/clock.js';
import { notFound, Problem } from '../common/problem.js';
import { AppConfig } from '../config.js';
import { DatabaseService, type Tx } from '../database/database.service.js';
import type { VisitStatus } from '../generated/prisma/enums.js';
import { hoursAt, overlaps, slotsOf } from './slots.js';
import type { Absence, Hours } from './visits.schemas.js';

/** These still take the doctor's time. */
export const active: VisitStatus[] = ['REQUESTED', 'SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR', 'COMPLETED'];

/** When each doctor works, and which times are still free. */
@Injectable()
export class ScheduleService {
  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async read(doctorId: number) {
    const today = new Date(localDay(new Date(), this.config.timezone));
    const [hours, absences] = await Promise.all([
      this.database.doctorHour.findMany({ where: { doctorId }, orderBy: [{ weekday: 'asc' }, { startMinute: 'asc' }] }),
      this.database.doctorAbsence.findMany({
        where: { doctorId, endsOn: { gte: today } },
        orderBy: { startsOn: 'asc' },
      }),
    ]);
    return { hours, absences };
  }

  async setHours(actor: StaffActor, doctorId: number, { hours }: Hours): Promise<void> {
    for (const [index, hour] of hours.entries()) {
      const range = { start: hour.startMinute, end: hour.endMinute };
      const clash = hours
        .slice(0, index)
        .some(
          (other) =>
            other.weekday === hour.weekday && overlaps(range, { start: other.startMinute, end: other.endMinute }),
        );
      if (clash) throw new Problem('check_fields', 422, { [`hours.${index}.startMinute`]: 'overlaps' });
    }
    await this.database.write(async (tx) => {
      await this.checkDoctor(tx, doctorId);
      const before = await tx.doctorHour.findMany({ where: { doctorId }, omit: { id: true, doctorId: true } });
      await tx.doctorHour.deleteMany({ where: { doctorId } });
      await tx.doctorHour.createMany({ data: hours.map((hour) => ({ ...hour, doctorId })) });
      await this.audit.record(tx, actor, {
        action: 'hours_changed',
        type: 'User',
        id: doctorId,
        before: { hours: before },
        after: { hours },
      });
    });
  }

  /** Says how many booked visits fall inside, so reception can move them. */
  async addAbsence(actor: StaffActor, doctorId: number, input: Absence) {
    return this.database.write(async (tx) => {
      await this.checkDoctor(tx, doctorId);
      return this.putAbsence(tx, actor, doctorId, input);
    });
  }

  /** A holiday: the same days off for every doctor, all or none. */
  async closeClinic(actor: StaffActor, input: Absence) {
    return this.database.write(async (tx) => {
      const doctors = await tx.user.findMany({
        where: { isPractitioner: true, isActive: true },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      let toMove = 0;
      for (const { id } of doctors) toMove += (await this.putAbsence(tx, actor, id, input)).toMove;
      return { doctors: doctors.length, toMove };
    });
  }

  private async putAbsence(tx: Tx, actor: StaffActor, doctorId: number, input: Absence) {
    const data = {
      doctorId,
      startsOn: new Date(input.startsOn),
      endsOn: new Date(input.endsOn),
      reason: input.reason,
    };
    const absence = await tx.doctorAbsence.create({ data });
    const from = dayBounds(input.startsOn, this.config.timezone).from;
    const to = dayBounds(input.endsOn, this.config.timezone).to;
    const toMove = await tx.visit.count({
      where: { doctorId, startsAt: { gte: from, lt: to }, status: { in: ['REQUESTED', 'SCHEDULED'] } },
    });
    await this.audit.record(tx, actor, { action: 'time_off_added', type: 'User', id: doctorId, after: input });
    return { id: absence.id, toMove };
  }

  async removeAbsence(actor: StaffActor, id: number): Promise<void> {
    await this.database.write(async (tx) => {
      const absence = await tx.doctorAbsence.findUnique({ where: { id } });
      if (!absence) throw notFound();
      await tx.doctorAbsence.delete({ where: { id } });
      const after = { startsOn: absence.startsOn, endsOn: absence.endsOn };
      await this.audit.record(tx, actor, { action: 'time_off_removed', type: 'User', id: absence.doctorId, after });
    });
  }

  /** Start times still open on a clinic day. */
  async freeTimes(doctorId: number, day: string, serviceId?: number): Promise<Date[]> {
    const zone = this.config.timezone;
    const { from, to } = dayBounds(day, zone);
    const hours = await this.hoursOn(this.database, doctorId, day);
    if (!hours.length) return [];
    const service = serviceId ? await this.database.service.findUnique({ where: { id: serviceId } }) : null;

    const [taken, operations] = await Promise.all([
      this.database.visit.findMany({
        where: { doctorId, isWalkIn: false, startsAt: { gte: from, lt: to }, status: { in: active } },
        select: { startsAt: true, endsAt: true },
      }),
      this.operations(this.database, doctorId, from, to),
    ]);
    const busy = [...taken, ...operations].map(({ startsAt, endsAt }) => ({
      start: startsAt.getTime(),
      end: endsAt.getTime(),
    }));
    return slotsOf(hours, service?.minutes)
      .map(({ start, end }) => ({
        start: momentAt(day, start, zone).getTime(),
        end: momentAt(day, end, zone).getTime(),
      }))
      .filter((slot) => slot.start > Date.now() && !busy.some((range) => overlaps(slot, range)))
      .map(({ start }) => new Date(start));
  }

  /** Time in a theatre is not free for the clinic, as the surgeon or in the team. */
  async operations(tx: Tx, userId: number, from: Date, to: Date): Promise<{ startsAt: Date; endsAt: Date }[]> {
    const rows = await tx.surgery.findMany({
      where: {
        status: { in: ['SCHEDULED', 'IN_THEATRE'] },
        startsAt: { gt: new Date(from.getTime() - 86_400_000), lt: to },
        endsAt: { gt: from },
        OR: [{ surgeonId: userId }, { team: { some: { userId } } }],
      },
      select: { startsAt: true, endsAt: true },
    });
    return rows.map(({ startsAt, endsAt }) => ({ startsAt: startsAt!, endsAt: endsAt! }));
  }

  /** When a visit that starts then would end. Refuses a time the doctor does not work. */
  async endOf(tx: Tx, doctorId: number, startsAt: Date, minutes?: number): Promise<Date> {
    const zone = this.config.timezone;
    if (startsAt.getTime() <= Date.now()) throw new Problem('check_fields', 422, { startsAt: 'in_the_past' });
    const hours = await this.hoursOn(tx, doctorId, localDay(startsAt, zone));
    const hour = hoursAt(hours, localMinute(startsAt, zone), minutes);
    if (!hour) throw new Problem('check_fields', 422, { startsAt: 'doctor_not_working' });
    return new Date(startsAt.getTime() + (minutes ?? hour.slotMinutes) * 60_000);
  }

  private async hoursOn(tx: Tx, doctorId: number, day: string) {
    const date = new Date(day);
    const [hours, away] = [
      await tx.doctorHour.findMany({ where: { doctorId, weekday: weekday(day) }, orderBy: { startMinute: 'asc' } }),
      await tx.doctorAbsence.count({ where: { doctorId, startsOn: { lte: date }, endsOn: { gte: date } } }),
    ];
    return away ? [] : hours;
  }

  async checkDoctor(tx: Tx, id: number): Promise<void> {
    if (!(await tx.user.count({ where: { id, isPractitioner: true, isActive: true } }))) {
      throw new Problem('check_fields', 422, { doctorId: 'not_a_doctor' });
    }
  }
}
