import { type Arrivals, type Days, type Draws, drawDays, meanOf, type Person, playDays } from './simulate.js';
import type { Lengths } from './lengths.js';
import { randomFrom } from './random.js';

export interface DayToPlan {
  doctorId: number;
  people: Person[];
  /** When the doctor starts and stops, in minutes from now. */
  opens: number;
  closes: number;
  slotMinutes: number;
}

/** What a plan costs, in minutes of a family's time. */
const costs = {
  /** A minute the doctor sits without a patient. */
  idle: 0.5,
  /** A minute past closing time, for the whole team. */
  overtime: 1.5,
  /** One more family to call about a new time. */
  call: 4,
  /** A minute later than the family was told. */
  shift: 0.05,
};
/** A family must hear of a new time this long before the old one. */
export const notice = 45;
const grid = 5;
const furthest = 90;
/** Smaller gains are not worth the calls. */
const worthIt = { minutes: 10, share: 0.1 };

interface Outcome {
  /** Minutes of waiting, for all families together. */
  waiting: number;
  overtime: number;
  cost: number;
}

function outcomeOf(days: Days, draws: Draws, day: DayToPlan, times: number[]): Outcome {
  let waiting = 0;
  for (let index = 0; index < days.wait.length; index++) waiting += days.wait[index];
  waiting /= draws.runs;
  const overtime = meanOf(days.finish.map((finish) => Math.max(0, finish - day.closes)));
  let calls = 0;
  for (const [index, { at }] of day.people.entries()) {
    if (times[index] !== at) calls += costs.call + costs.shift * (times[index] - at);
  }
  return { waiting, overtime, cost: waiting + costs.idle * meanOf(days.idle) + costs.overtime * overtime + calls };
}

const lengthOf = (day: DayToPlan, index: number) => day.people[index].booked ?? day.slotMinutes;

/** Moves one patient later and pushes the ones after, only as far as they must go. */
function shifted(day: DayToPlan, order: number[], times: number[], place: number, by: number): number[] | undefined {
  const next = [...times];
  next[order[place]] += by;
  for (let after = place + 1; after < order.length; after++) {
    const earliest = next[order[after - 1]] + lengthOf(day, order[after - 1]);
    if (next[order[after]] >= earliest) break;
    next[order[after]] =
      Math.ceil((earliest - day.people[order[after]].at) / grid) * grid + day.people[order[after]].at;
  }
  const allowed = order.every((index) => {
    const { at } = day.people[index];
    if (next[index] === at) return true;
    return at >= notice && next[index] - at <= furthest && next[index] + lengthOf(day, index) <= day.closes;
  });
  return allowed ? next : undefined;
}

/**
 * Looks for later times that cost the families less than the times they have. It starts from
 * the plan as it is and keeps every change that helps, until none does. All plans meet the same
 * simulated days. The winner is measured again on new days, because the days it was chosen on flatter it.
 */
export function replan(day: DayToPlan, lengths: Lengths, arrivals: Arrivals, seed = 1) {
  const order = day.people
    .map((_, index) => index)
    .filter((index) => day.people[index].state === 'coming')
    .toSorted((one, two) => day.people[one].at - day.people[two].at);
  const now = day.people.map(({ at }) => at);
  const judge = (runs: number, from: number) => {
    const draws = drawDays(day.people, day.doctorId, lengths, arrivals, runs, randomFrom(from));
    return (times: number[]) => outcomeOf(playDays(day.people, draws, day.opens, times), draws, day, times);
  };

  const quick = judge(150, seed);
  let times = now;
  let best = quick(times).cost;
  for (let round = 0; round < 6; round++) {
    let better = false;
    for (let place = 0; place < order.length; place++) {
      if (day.people[order[place]].at < notice) continue;
      for (const by of [-10, -grid, grid, 10, 15, 20, 30, 45]) {
        // Never before the time the family has, and never into the patient before.
        const time = times[order[place]] + by;
        if (time < now[order[place]]) continue;
        if (by < 0 && place && time < times[order[place - 1]] + lengthOf(day, order[place - 1])) continue;
        const next = by < 0 ? times.with(order[place], time) : shifted(day, order, times, place, by);
        if (!next) continue;
        const { cost } = quick(next);
        if (cost < best - 0.01) {
          best = cost;
          times = next;
          better = true;
        }
      }
    }
    if (!better) break;
  }

  const fair = judge(1000, seed + 1);
  const [before, after] = [fair(now), fair(times)];
  const saved = before.waiting - after.waiting;
  const isWorthIt = after.cost < before.cost && saved >= worthIt.minutes && saved >= worthIt.share * before.waiting;
  return {
    before: { waiting: before.waiting, overtime: before.overtime },
    after: isWorthIt ? { waiting: after.waiting, overtime: after.overtime } : undefined,
    moves: isWorthIt
      ? order.flatMap((index) =>
          times[index] === now[index] ? [] : [{ id: day.people[index].id, by: times[index] - now[index] }],
        )
      : [],
  };
}

export interface Fit {
  at: number;
  /** What the extra patient would wait. */
  ownWait: number;
  /** Minutes it adds to the waiting of all the others together. */
  addedWait: number;
  /** The chance that the doctor stays more than ten minutes past closing time. */
  lateChance: number;
}

/** What one more patient at each of these times would mean for everyone, best first. */
export function fits(
  day: DayToPlan,
  times: number[],
  lengths: Lengths,
  arrivals: Arrivals,
  seed = 1,
  booked?: number,
): Fit[] {
  const extra: Person = { id: -1, type: 'ROUTINE', state: 'coming', at: 0, miss: 0, booked };
  const people = [...day.people, extra];
  const last = people.length - 1;
  const draws = drawDays(people, day.doctorId, lengths, arrivals, 300, randomFrom(seed));
  // The same days, but the extra patient never comes.
  const without = { ...draws, arrival: draws.arrival.map((by, cell) => (cell % people.length === last ? NaN : by)) };
  const planned = people.map(({ at }) => at);
  const usual = playDays(people, without, day.opens, planned);
  const usualWait = usual.wait.reduce((sum, wait) => sum + wait, 0) / draws.runs;

  return times
    .map((at) => {
      const days = playDays(people, draws, day.opens, planned.with(last, at));
      let ownWait = 0;
      for (let run = 0; run < draws.runs; run++) ownWait += days.wait[run * people.length + last] / draws.runs;
      const all = days.wait.reduce((sum, wait) => sum + wait, 0) / draws.runs;
      const lateChance = meanOf(days.finish.map((finish) => Number(finish > day.closes + 10)));
      return { at, ownWait, addedWait: Math.max(0, all - ownWait - usualWait), lateChance };
    })
    .toSorted((one, two) => scoreOf(one) - scoreOf(two));
}

const scoreOf = ({ ownWait, addedWait, lateChance }: Fit) => ownWait + addedWait + 60 * lateChance;
