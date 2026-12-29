/** One vaccine a patient still needs. Every day is a whole number, counted from one fixed date. */
export interface Need {
  vaccineId: number;
  /** Two live vaccines go on the same day or four weeks apart. */
  isLive: boolean;
  /** When the last dose of this vaccine was given. */
  last?: number;
  doses: { doseNumber: number; due: number; gap: number }[];
}

export interface Problem {
  today: number;
  needs: Need[];
  /** When any live vaccine was last given. */
  lastLive?: number;
  isOpen: (day: number) => boolean;
}

export type Why = 'today' | 'age' | 'gap' | 'live' | 'closed' | 'joined';
export interface PlannedVisit {
  day: number;
  doses: { vaccineId: number; doseNumber: number; why: Why; late: number }[];
}
export interface CatchUp {
  visits: PlannedVisit[];
  /** Days all doses together wait past their dates. */
  late: number;
  /** False when the search stopped early, so a better plan may exist. */
  isProven: boolean;
  /** The same doses, each on its first possible day. */
  plain: { visits: number; late: number };
}

export const liveGap = 28;
/** One trip to the clinic is worth this many days of waiting, over all doses together. */
export const visitWorth = 21;
const mostSteps = 200_000;
/** After this many closed days in a row the calendar is ignored, not searched for ever. */
const longestClosure = 60;

interface State {
  day: number;
  next: number[];
  last: (number | undefined)[];
  lastLive?: number;
}

/**
 * Finds the plan with the lowest cost: 21 for each visit, and 1 for each day a dose waits.
 *
 * The search is exact and still small, for two reasons. A visit that is not on the first possible
 * day of one of its doses can move earlier without harm, so only those days are tried. And a dose
 * that can be given at a visit never gains by waiting, unless it is live: a live vaccine closes the
 * next four weeks for the others. So each visit has two choices at most: all live vaccines, or none.
 */
export function planCatchUp({ today, needs, lastLive, isOpen }: Problem): CatchUp {
  const openFrom = (day: number): number => {
    for (let tried = day; tried < day + longestClosure; tried++) if (isOpen(tried)) return tried;
    return day;
  };
  /** The first day this vaccine's next dose may be given, before looking at the calendar. */
  const possible = (state: State, index: number): number => {
    const need = needs[index];
    const dose = need.doses[state.next[index]];
    const last = state.last[index];
    return Math.max(
      state.day,
      dose.due,
      last === undefined ? -Infinity : last + dose.gap,
      need.isLive && state.lastLive !== undefined ? state.lastLive + liveGap : -Infinity,
    );
  };
  const left = (state: State) => needs.flatMap((need, index) => (state.next[index] < need.doses.length ? [index] : []));

  /** What the doses still missing cost at the very least: each vaccine alone, without a calendar. */
  const atLeast = (state: State): number => {
    let visits = 0;
    let late = 0;
    for (const index of left(state)) {
      const { doses } = needs[index];
      visits = Math.max(visits, doses.length - state.next[index]);
      let day = possible(state, index);
      for (let place = state.next[index]; place < doses.length; place++) {
        if (place > state.next[index]) day = Math.max(doses[place].due, day + doses[place].gap);
        late += day - doses[place].due;
      }
    }
    return visits * visitWorth + late;
  };

  const start: State = { day: today, next: needs.map(() => 0), last: needs.map(({ last }) => last), lastLive };
  let best = Infinity;
  let bestDays: { day: number; given: number[] }[] = [];
  let steps = 0;
  const seen = new Map<string, number>();
  const path: { day: number; given: number[] }[] = [];

  const search = (state: State, cost: number): void => {
    const missing = left(state);
    if (!missing.length) {
      if (cost < best) {
        best = cost;
        bestDays = [...path];
      }
      return;
    }
    if (++steps > mostSteps || cost + atLeast(state) >= best) return;
    // Only what still limits the future matters, so equal futures are searched once.
    const key = [
      state.day,
      ...missing.map((index) => `${index}.${state.next[index]}.${possible(state, index)}`),
      state.lastLive,
    ].join();
    if ((seen.get(key) ?? Infinity) <= cost) return;
    seen.set(key, cost);

    const first = new Map(missing.map((index) => [index, possible(state, index)]));
    const days = [...new Set([...first.values()].map(openFrom))].sort((one, two) => one - two);
    for (const day of days) {
      const ready = missing.filter((index) => first.get(index)! <= day);
      const live = ready.filter((index) => needs[index].isLive);
      const others = ready.filter((index) => !needs[index].isLive);
      for (const given of live.length ? [ready, others] : [ready]) {
        if (!given.length) continue;
        const next = [...state.next];
        const last = [...state.last];
        let late = 0;
        for (const index of given) {
          late += day - needs[index].doses[next[index]].due;
          last[index] = day;
          next[index]++;
        }
        const wasLive = given.length > others.length;
        path.push({ day, given });
        search({ day: day + 1, next, last, lastLive: wasLive ? day : state.lastLive }, cost + visitWorth + late);
        path.pop();
      }
    }
  };
  search(start, 0);

  // The way a card is usually read: come back whenever something is due.
  let plain: State = start;
  const plainPlan = { visits: 0, late: 0 };
  for (let missing = left(plain); missing.length; missing = left(plain)) {
    const day = Math.min(...missing.map((index) => openFrom(possible(plain, index))));
    const given = missing.filter((index) => possible(plain, index) <= day);
    const [next, last] = [[...plain.next], [...plain.last]];
    for (const index of given) {
      plainPlan.late += day - needs[index].doses[next[index]].due;
      last[index] = day;
      next[index]++;
    }
    const wasLive = given.some((index) => needs[index].isLive);
    plain = { day: day + 1, next, last, lastLive: wasLive ? day : plain.lastLive };
    plainPlan.visits++;
  }

  // Walks the winning plan once more, to say why each dose is on its day.
  let state: State = start;
  let late = 0;
  const visits = bestDays.map(({ day, given }): PlannedVisit => {
    const doses = given.map((index) => {
      const need = needs[index];
      const dose = need.doses[state.next[index]];
      const last = state.last[index];
      const wait = day - dose.due;
      late += wait;
      const from = possible(state, index);
      const why: Why =
        openFrom(from) < day
          ? 'joined'
          : from < day
            ? 'closed'
            : dose.due === day
              ? 'age'
              : need.isLive &&
                  state.lastLive !== undefined &&
                  state.lastLive + liveGap === day &&
                  (last ?? 0) + dose.gap < day
                ? 'live'
                : last !== undefined && last + dose.gap === day
                  ? 'gap'
                  : 'today';
      return { vaccineId: need.vaccineId, doseNumber: dose.doseNumber, why, late: wait };
    });
    const [next, last] = [[...state.next], [...state.last]];
    for (const index of given) {
      last[index] = day;
      next[index]++;
    }
    const wasLive = given.some((index) => needs[index].isLive);
    state = { day: day + 1, next, last, lastLive: wasLive ? day : state.lastLive };
    return { day, doses };
  });
  return { visits, late, isProven: steps <= mostSteps, plain: plainPlan };
}

export interface Batch {
  id: number;
  vaccineId: number;
  batchNumber: string;
  expiresOn: number;
  left: number;
}

/** Sets aside a batch for each dose: the one that expires first and is still good on that day. */
export function setAside(visits: PlannedVisit[], batches: Batch[]): Map<string, Batch> {
  const held = batches
    .toSorted((one, two) => one.expiresOn - two.expiresOn)
    .map((batch) => ({ batch, left: batch.left }));
  const chosen = new Map<string, Batch>();
  for (const { day, doses } of visits) {
    for (const { vaccineId, doseNumber } of doses) {
      const found = held.find((one) => one.batch.vaccineId === vaccineId && one.batch.expiresOn >= day && one.left > 0);
      if (!found) continue;
      found.left--;
      chosen.set(`${vaccineId}:${doseNumber}`, found.batch);
    }
  }
  return chosen;
}
