import type { VisitType } from '../generated/prisma/enums.js';
import { Lengths, type PastLength } from './lengths.js';
import { randomFrom } from './random.js';
import { columnOf, drawDays, type Person, playDays, rangeOf } from './simulate.js';

/** A visit of a past day. Times are in minutes on one clock that runs through all days. */
export interface PastVisit {
  id: number;
  doctorId: number;
  type: VisitType;
  day: string;
  booked: number;
  bookedLength: number;
  isWalkIn: boolean;
  arrived?: number;
  called?: number;
  done?: number;
}

export interface Tried {
  id: number;
  day: string;
  /** Patients waiting before this one, and how long the visit in the room had lasted, if there was one. */
  waiting: number;
  lasted?: number;
  /** Minutes from the arrival until the doctor called. */
  real: number;
  likely: number;
  from: number;
  to: number;
  /** What a simple rule says: the booked length for each patient ahead. */
  rule: number;
}

/**
 * Goes back to the moment each patient arrived and predicts the wait again, using only what was
 * known at that moment: the lengths of earlier days and who was there. The queue follows the arrivals,
 * so nobody who comes later can go in before this patient.
 */
export function replay(visits: PastVisit[], from: string, runs = 200): Tried[] {
  const lengthOf = (visit: PastVisit): PastLength[] =>
    visit.called === undefined || visit.done === undefined
      ? []
      : [
          {
            doctorId: visit.doctorId,
            type: visit.type,
            minutes: visit.done - visit.called,
            booked: visit.bookedLength,
          },
        ];
  const days = [...new Set(visits.map(({ day }) => day))].filter((day) => day >= from).toSorted();

  return days.flatMap((day) => {
    const earlier = visits.filter((visit) => visit.day < day);
    const lengths = new Lengths(earlier.flatMap(lengthOf));
    const today = visits.filter((visit) => visit.day === day);

    return today.flatMap((visit) => {
      const { arrived: now, called } = visit;
      if (now === undefined || called === undefined || called < now) return [];
      const people = today.flatMap((other): Person[] => {
        if (other.doctorId !== visit.doctorId || (other.done !== undefined && other.done <= now)) return [];
        const { id, type, bookedLength: booked } = other;
        if (other.called !== undefined && other.called <= now)
          return [{ id, type, booked, state: 'with', at: other.called - now, miss: 0 }];
        if (other.arrived !== undefined && other.arrived <= now)
          return [{ id, type, booked, state: 'waiting', at: other.arrived - now, miss: 0 }];
        return [];
      });
      const index = people.findIndex(({ id }) => id === visit.id);
      const draws = drawDays(people, visit.doctorId, lengths, [], runs, randomFrom(visit.id));
      const range = rangeOf(columnOf(playDays(people, draws, 0).start, index, people.length));
      if (!range) return [];
      const waiting = people.filter(({ state, id }) => state === 'waiting' && id !== visit.id).length;
      const inside = people.find(({ state, id }) => state === 'with' && id !== visit.id);
      const ahead = people.filter(({ id }) => id !== visit.id);
      const rule = ahead.reduce((sum, { booked }) => sum + booked!, 0);
      return [{ id: visit.id, day, waiting, lasted: inside && -inside.at, real: called - now, ...range, rule }];
    });
  });
}

/** How close the predictions came, beside the simple rule. */
export function gradeOf(tried: Tried[]) {
  if (!tried.length) return undefined;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    visits: tried.length,
    error: mean(tried.map(({ likely, real }) => Math.abs(likely - real))),
    ruleError: mean(tried.map(({ rule, real }) => Math.abs(rule - real))),
    inside: mean(tried.map(({ from, to, real }) => Number(real >= from - 2.5 && real <= to + 2.5))),
    width: mean(tried.map(({ from, to }) => to - from)),
  };
}
