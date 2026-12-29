import { Injectable } from '@nestjs/common';
import { addDays, dayBounds, localDay, localMinute, momentAt, weekday } from '../common/clock.js';
import { AppConfig } from '../config.js';
import { DatabaseService } from '../database/database.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { Lengths, type PastLength } from './lengths.js';
import { MissedModel } from './missed.js';
import { randomFrom } from './random.js';
import { gradeOf, type PastVisit, replay } from './replay.js';
import { type DayToPlan, fits, notice, replan } from './replan.js';
import { type Arrivals, columnOf, drawDays, meanOf, type Person, playDays, type Range, rangeOf } from './simulate.js';

const minute = 60_000;
const runs = 1000;
/** Visits older than this say little about how the clinic works now. */
const memoryDays = 180;
const mostVisits = 5000;
/** Enough to judge the predictions, and little enough that nobody waits for the answer. */
const mostReplayed = 2000;
const fresh = { knowledge: 10 * minute, day: 15_000 };

const shown = {
  id: true,
  patientId: true,
  doctorId: true,
  type: true,
  status: true,
  isWalkIn: true,
  startsAt: true,
  endsAt: true,
  createdAt: true,
  requestedById: true,
  queueNumber: true,
  checkedInAt: true,
  calledAt: true,
  version: true,
  patient: {
    select: {
      id: true,
      fullName: true,
      primaryGuardian: { select: { guardian: { select: { fullName: true, phone: true } } } },
    },
  },
  doctor: { select: { id: true, name: true, title: true } },
} as const satisfies Prisma.VisitSelect;
type Row = Prisma.VisitGetPayload<{ select: typeof shown }>;

interface Knowledge {
  past: PastLength[];
  arrivals: Arrivals;
  missed: MissedModel;
}
interface DoctorDay extends DayToPlan {
  doctor: Row['doctor'];
  visits: Row[];
  lengths: Lengths;
  isWorking: boolean;
  /** Times in a theatre, which the clinic cannot use. */
  operations: { start: number; end: number }[];
}

/** Keeps an answer for a while. All who ask meanwhile wait for the same one. */
class Kept<T> {
  private readonly answers = new Map<string, { until: number; answer: Promise<T> }>();

  constructor(private readonly keepFor: number) {}

  get(key: string, make: () => Promise<T>): Promise<T> {
    const kept = this.answers.get(key);
    if (kept && kept.until > Date.now()) return kept.answer;
    if (this.answers.size > 50) this.answers.clear();
    const answer = make();
    this.answers.set(key, { until: Date.now() + this.keepFor, answer });
    answer.catch(() => this.answers.delete(key));
    return answer;
  }

  forget = () => this.answers.clear();
}

/** Turns simulated minutes into clock times people can read. */
const roundTo = 5 * minute;
const clockRange = ({ from, likely, to }: Range, now: number) => {
  const start = Math.floor((now + from * minute) / roundTo) * roundTo;
  const end = Math.max(Math.ceil((now + to * minute) / roundTo) * roundTo, start + roundTo);
  return { from: new Date(start), likely: new Date(now + likely * minute), to: new Date(end) };
};

/** Predicts a clinic day from the clinic's own past, and looks for a better plan when it runs late. */
@Injectable()
export class DayService {
  private readonly knowledge = new Kept<Knowledge>(fresh.knowledge);
  private readonly days = new Kept<Awaited<ReturnType<DayService['predict']>>>(fresh.day);

  constructor(
    private readonly config: AppConfig,
    private readonly database: DatabaseService,
  ) {}

  /** Someone arrived, went in or left, so the last prediction is over. */
  changed(): void {
    this.days.forget();
  }

  /** When each patient of today will be called, and when each doctor finishes. */
  today() {
    return this.days.get('today', () => this.predict());
  }

  private async predict() {
    const now = Date.now();
    const doctors = await this.load(this.dayText(now), now);
    return doctors.map(({ doctor, visits, people, lengths, opens, closes, isWorking, arrivals }) => {
      // The same seed all day, so a range moves only when something happens.
      const draws = drawDays(people, doctor.id, lengths, arrivals, runs, randomFrom(doctor.id));
      const { start, finish } = playDays(people, draws, opens);
      const end = rangeOf(finish)!;
      return {
        doctor,
        closesAt: isWorking ? new Date(now + closes * minute) : null,
        finish: people.length ? clockRange(end, now) : null,
        lateChance: isWorking ? meanOf(finish.map((at) => Number(at > closes + 10))) : null,
        people: visits.map((visit, index) => {
          const range = visit.status === 'WITH_DOCTOR' ? undefined : rangeOf(columnOf(start, index, people.length));
          return {
            visitId: visit.id,
            patient: { id: visit.patient.id, fullName: visit.patient.fullName },
            queueNumber: visit.queueNumber,
            status: visit.status,
            startsAt: visit.startsAt,
            isExtra: visit.isWalkIn,
            turn: range ? clockRange(range, now) : null,
            miss: visit.status === 'SCHEDULED' ? people[index].miss : null,
          };
        }),
      };
    });
  }

  /** Later times for families still at home, when the doctor runs late and it is worth the calls. */
  async plans() {
    const now = Date.now();
    const doctors = await this.load(this.dayText(now), now);
    return doctors.flatMap((day) => {
      // Around a surgery nothing is moved: the theatre decides how the day goes on.
      if (day.operations.length) return [];
      if (!day.isWorking || !day.people.some(({ state, at }) => state === 'coming' && at >= notice)) return [];
      const { before, after, moves } = replan(day, day.lengths, day.arrivals);
      if (!after) return [];
      return [
        {
          doctor: day.doctor,
          before,
          after,
          moves: moves.map(({ id, by }) => {
            const visit = day.visits.find((one) => one.id === id)!;
            return {
              visitId: id,
              version: visit.version,
              patient: { id: visit.patient.id, fullName: visit.patient.fullName },
              guardian: visit.patient.primaryGuardian?.guardian ?? null,
              startsAt: visit.startsAt,
              newStartsAt: new Date(visit.startsAt.getTime() + by * minute),
            };
          }),
        },
      ];
    });
  }

  /**
   * The times that suit one more patient best. A time that is taken counts too, when the patient
   * who has it will often not come. `now` is for a patient already at the door.
   */
  async fits(doctorId: number, dayText: string, serviceId?: number) {
    const now = Date.now();
    const [[day], service] = await Promise.all([
      this.load(dayText, now, doctorId),
      serviceId ? this.database.service.findUnique({ where: { id: serviceId }, select: { minutes: true } }) : null,
    ]);
    if (!day?.isWorking) return { times: [], now: null };
    const length = service?.minutes ?? day.slotMinutes;
    const taken = day.visits.flatMap((visit, index) => (visit.isWalkIn ? [] : [day.people[index]]));
    const times: number[] = [];
    for (const { start, end } of day.shifts) {
      for (let at = start; at + length <= end; at += day.slotMinutes)
        if (at > 0 && !day.operations.some((one) => one.start < at + length && at < one.end)) times.push(at);
    }
    const found = fits(day, [0, ...times], day.lengths, day.arrivals, 1, service?.minutes);
    const view = ({ at, ownWait, addedWait, lateChance }: (typeof found)[number]) => ({
      startsAt: new Date(now + at * minute),
      isTaken: taken.some(
        (person) => person.at < at + length - 0.01 && at < person.at + (person.booked ?? day.slotMinutes) - 0.01,
      ),
      ownWait: Math.round(ownWait),
      addedWait: Math.round(addedWait),
      lateChance,
    });
    const isToday = dayText === this.dayText(now);
    return {
      times: found.filter(({ at }) => at > 0).map(view),
      now: isToday && day.opens <= 0 && day.closes > 0 ? view(found.find(({ at }) => at === 0)!) : null,
    };
  }

  /** How good the predictions were lately: every arrival is predicted again and compared with what happened. */
  quality() {
    return this.grades.get('quality', async () => {
      const now = Date.now();
      const today = this.dayText(now);
      const rows = await this.database.visit.findMany({
        where: {
          startsAt: {
            gte: dayBounds(addDays(today, -90), this.config.timezone).from,
            lt: dayBounds(today, this.config.timezone).from,
          },
          status: { in: ['COMPLETED', 'NO_SHOW'] },
        },
        select: {
          id: true,
          doctorId: true,
          type: true,
          startsAt: true,
          endsAt: true,
          isWalkIn: true,
          checkedInAt: true,
          calledAt: true,
          completedAt: true,
        },
        orderBy: { startsAt: 'desc' },
        take: mostReplayed,
      });
      const at = (moment: Date | null) => (moment ? moment.getTime() / minute : undefined);
      const visits = rows.map((row): PastVisit => ({
        id: row.id,
        doctorId: row.doctorId,
        type: row.type,
        isWalkIn: row.isWalkIn,
        day: localDay(row.startsAt, this.config.timezone),
        booked: at(row.startsAt)!,
        bookedLength: (row.endsAt.getTime() - row.startsAt.getTime()) / minute,
        arrived: at(row.checkedInAt),
        called: at(row.calledAt),
        done: at(row.completedAt),
      }));
      const { missed } = await this.learn();
      return {
        turns: gradeOf(replay(visits, addDays(today, -30))) ?? null,
        missed: missed.trial ? { ...missed.trial, isUsed: missed.learned } : null,
      };
    });
  }
  private readonly grades = new Kept<{
    turns: ReturnType<typeof gradeOf> | null;
    missed: (NonNullable<MissedModel['trial']> & { isUsed: boolean }) | null;
  }>(60 * minute);

  private learn(): Promise<Knowledge> {
    return this.knowledge.get('all', async () => {
      const now = new Date();
      const rows = await this.database.visit.findMany({
        where: {
          startsAt: { gte: new Date(now.getTime() - memoryDays * 86_400_000), lt: now },
          status: { in: ['COMPLETED', 'NO_SHOW'] },
        },
        select: {
          patientId: true,
          doctorId: true,
          type: true,
          status: true,
          isWalkIn: true,
          startsAt: true,
          endsAt: true,
          createdAt: true,
          requestedById: true,
          checkedInAt: true,
          calledAt: true,
          completedAt: true,
        },
        orderBy: { startsAt: 'desc' },
        take: mostVisits,
      });
      const between = (from: Date, to: Date) => (to.getTime() - from.getTime()) / minute;
      const booked = rows.filter(({ isWalkIn }) => !isWalkIn);
      return {
        past: rows.flatMap(({ doctorId, type, startsAt, endsAt, calledAt, completedAt }) =>
          calledAt && completedAt
            ? [{ doctorId, type, minutes: between(calledAt, completedAt), booked: between(startsAt, endsAt) }]
            : [],
        ),
        arrivals: booked.flatMap(({ checkedInAt, startsAt }) => {
          const by = checkedInAt && between(startsAt, checkedInAt);
          return by !== null && Math.abs(by) < 120 ? [by] : [];
        }),
        missed: new MissedModel(booked.map((row) => ({ ...this.booking(row), missed: row.status === 'NO_SHOW' }))),
      };
    });
  }

  private booking = (row: Pick<Row, 'patientId' | 'type' | 'startsAt' | 'createdAt' | 'requestedById'>) => ({
    patientId: row.patientId,
    type: row.type,
    startsAt: row.startsAt,
    bookedAt: row.createdAt,
    byParent: row.requestedById !== null,
    minute: localMinute(row.startsAt, this.config.timezone),
  });

  /** One day of each doctor who works or has visits then, with everything in minutes from now. */
  private async load(dayText: string, now: number, doctorId?: number) {
    const zone = this.config.timezone;
    const { from, to } = dayBounds(dayText, zone);
    const date = new Date(dayText);
    const [{ past, arrivals, missed }, rows, doctors, away, surgeries] = await Promise.all([
      this.learn(),
      this.database.visit.findMany({
        where: {
          doctorId,
          startsAt: { gte: from, lt: to },
          status: { in: ['SCHEDULED', 'CHECKED_IN', 'WITH_DOCTOR'] },
        },
        select: shown,
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
      this.database.user.findMany({
        where: { id: doctorId, isPractitioner: true, isActive: true },
        select: {
          id: true,
          name: true,
          title: true,
          hours: { where: { weekday: weekday(dayText) }, orderBy: { startMinute: 'asc' } },
        },
        orderBy: { id: 'asc' },
      }),
      this.database.doctorAbsence.findMany({
        where: { startsOn: { lte: date }, endsOn: { gte: date } },
        select: { doctorId: true },
      }),
      this.database.surgery.findMany({
        where: {
          status: { in: ['SCHEDULED', 'IN_THEATRE'] },
          startsAt: { gt: new Date(from.getTime() - 86_400_000), lt: to },
          endsAt: { gt: new Date(Math.max(from.getTime(), now)) },
        },
        select: { startsAt: true, endsAt: true, surgeonId: true, team: { select: { userId: true } } },
      }),
    ]);
    const inMinutes = (moment: Date) => (moment.getTime() - now) / minute;
    const isAway = new Set(away.map((one) => one.doctorId));

    return doctors.flatMap(({ hours, ...doctor }) => {
      const visits = rows.filter((row) => row.doctorId === doctor.id);
      const isWorking = hours.length > 0 && !isAway.has(doctor.id);
      if (!isWorking && !visits.length) return [];
      const shifts = isWorking
        ? hours.map(({ startMinute, endMinute }) => ({
            start: inMinutes(momentAt(dayText, startMinute, zone)),
            end: inMinutes(momentAt(dayText, endMinute, zone)),
          }))
        : [];
      const slotMinutes = hours[0]?.slotMinutes ?? 15;
      const people = visits.map((row): Person => {
        const { id, type } = row;
        const booked = (row.endsAt.getTime() - row.startsAt.getTime()) / minute;
        if (row.status === 'WITH_DOCTOR')
          return { id, type, booked, state: 'with', at: inMinutes(row.calledAt!), miss: 0 };
        // Whoever has the lower number goes first, also after being sent back to wait.
        if (row.status === 'CHECKED_IN')
          return { id, type, booked, state: 'waiting', at: row.queueNumber! - 10_000, miss: 0 };
        return {
          id,
          type,
          booked,
          state: 'coming',
          at: inMinutes(row.startsAt),
          miss: missed.chance(this.booking(row)),
        };
      });
      return [
        {
          doctorId: doctor.id,
          doctor,
          visits,
          people,
          arrivals,
          shifts,
          isWorking,
          operations: surgeries
            .filter(({ surgeonId, team }) => surgeonId === doctor.id || team.some(({ userId }) => userId === doctor.id))
            .map(({ startsAt, endsAt }) => ({ start: inMinutes(startsAt!), end: inMinutes(endsAt!) })),
          slotMinutes,
          lengths: new Lengths(past, slotMinutes),
          opens: shifts[0]?.start ?? 0,
          closes: shifts.at(-1)?.end ?? 0,
        } satisfies DoctorDay & { arrivals: Arrivals; shifts: { start: number; end: number }[] },
      ];
    });
  }

  private dayText = (now: number): string => localDay(new Date(now), this.config.timezone);
}
