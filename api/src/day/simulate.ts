import type { VisitType } from '../generated/prisma/enums.js';
import type { Lengths } from './lengths.js';
import { quantile } from './random.js';

/** One patient in one doctor's day. Every time is in minutes from now. */
export interface Person {
  id: number;
  type: VisitType;
  state: 'with' | 'waiting' | 'coming';
  /** With the doctor: when they went in. Waiting: when they arrived. Coming: the booked time. */
  at: number;
  /** The chance that a booked patient does not come. */
  miss: number;
  /** The booked length in minutes, when it is not one slot. */
  booked?: number;
}

/** Early (below zero) or late arrivals of the past, in minutes from the booked time. */
export type Arrivals = number[];
const usualArrivals: Arrivals = [-15, -10, -8, -5, -5, -2, 0, 3, 6, 12];

/**
 * All chance in some simulated days, drawn once. Two plans tried on the same draws differ
 * only because of the plan, so a small number of days is enough to compare them.
 */
export interface Draws {
  runs: number;
  length: Float64Array;
  /** Minutes after the booked time, or NaN when the patient does not come. */
  arrival: Float64Array;
}

export function drawDays(
  people: Person[],
  doctorId: number,
  lengths: Lengths,
  past: Arrivals,
  runs: number,
  random: () => number,
): Draws {
  const count = people.length;
  const draws: Draws = { runs, length: new Float64Array(runs * count), arrival: new Float64Array(runs * count) };
  const arrivals = past.length >= 20 ? past : usualArrivals;
  // A patient who is late now can only come later still, and the longer it is, the less likely they come at all.
  const later = people.map(({ state, at }) =>
    state === 'coming' && at < 0 ? arrivals.filter((by) => by > -at) : arrivals,
  );
  const miss = people.map((person, index) => {
    const stillComing = (1 - person.miss) * (later[index].length / arrivals.length);
    return person.miss + stillComing === 0 ? 1 : person.miss / (person.miss + stillComing);
  });
  for (let run = 0; run < runs; run++) {
    for (let index = 0; index < count; index++) {
      const { state, type, at, booked } = people[index];
      const cell = run * count + index;
      draws.length[cell] =
        state === 'with'
          ? lengths.left(doctorId, type, -at, random, booked)
          : lengths.draw(doctorId, type, random, booked);
      const options = later[index];
      const comes = state !== 'coming' || (options.length > 0 && random() >= miss[index]);
      draws.arrival[cell] = comes ? (state === 'coming' ? options[Math.floor(random() * options.length)] : 0) : NaN;
    }
  }
  return draws;
}

export interface Days {
  /** When each patient goes in, for each run, or NaN when they do not come. */
  start: Float64Array;
  /** What each patient waits after arriving, from now on. */
  wait: Float64Array;
  finish: Float64Array;
  /** Minutes the doctor sits without a patient before the last one. */
  idle: Float64Array;
}

/**
 * Plays the rest of the day many times. The doctor takes the patients in the order they
 * arrive, as the queue numbers do. `times` replaces the booked times, to try another plan.
 */
export function playDays(people: Person[], draws: Draws, opens: number, times?: number[]): Days {
  const { runs } = draws;
  const count = people.length;
  const start = new Float64Array(runs * count).fill(NaN);
  const wait = new Float64Array(runs * count);
  const finish = new Float64Array(runs);
  const idle = new Float64Array(runs);
  const present = people.map((_, index) => index).filter((index) => people[index].state === 'waiting');
  present.sort((one, two) => people[one].at - people[two].at);
  const inside = people.findIndex(({ state }) => state === 'with');
  const coming = people.map((_, index) => index).filter((index) => people[index].state === 'coming');
  const order = new Int32Array(coming.length);
  const arrives = new Float64Array(count);

  for (let run = 0; run < runs; run++) {
    const row = run * count;
    let free = Math.max(0, opens);
    if (inside >= 0) {
      free = draws.length[row + inside];
      start[row + inside] = people[inside].at;
    }
    for (const index of present) {
      start[row + index] = free;
      wait[row + index] = free;
      free += draws.length[row + index];
    }
    let size = 0;
    for (const index of coming) {
      const by = draws.arrival[row + index];
      if (Number.isNaN(by)) continue;
      const arrival = Math.max(0, (times ? times[index] : people[index].at) + by);
      arrives[index] = arrival;
      let place = size++;
      while (place > 0 && arrives[order[place - 1]] > arrival) {
        order[place] = order[place - 1];
        place--;
      }
      order[place] = index;
    }
    for (let place = 0; place < size; place++) {
      const index = order[place];
      const arrival = arrives[index];
      if (arrival > free) idle[run] += arrival - free;
      free = Math.max(free, arrival);
      start[row + index] = free;
      wait[row + index] = free - arrival;
      free += draws.length[row + index];
    }
    finish[run] = free;
  }
  return { start, wait, finish, idle };
}

export interface Range {
  from: number;
  likely: number;
  to: number;
}

/** Eight of ten simulated days fall between `from` and `to`. */
export function rangeOf(values: Float64Array): Range | undefined {
  const known = values.filter((value) => !Number.isNaN(value)).sort();
  if (!known.length) return undefined;
  return { from: quantile(known, 0.1), likely: quantile(known, 0.5), to: quantile(known, 0.9) };
}

/** One patient's values over all runs. */
export const columnOf = (values: Float64Array, index: number, count: number): Float64Array =>
  Float64Array.from({ length: values.length / count }, (_, run) => values[run * count + index]);

export const meanOf = (values: ArrayLike<number>): number => {
  let sum = 0;
  for (let index = 0; index < values.length; index++) sum += values[index];
  return values.length ? sum / values.length : 0;
};
