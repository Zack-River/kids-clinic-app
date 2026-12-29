const hour = 3_600_000;
const day = 24 * hour;

/** Time that someone spent in one bed. */
export interface Lying {
  admissionId: number;
  bedId: number;
  roomId: number;
  from: number;
  /** Now, for someone who is still there. */
  to: number;
}
export interface Exposure {
  admissionId: number;
  /** Hours in the same room, from the first contagious moment on. */
  hours: number;
  /** Lay in the bed right after the patient, while the germ may still be on it. */
  nextInBed: boolean;
  lastAt: number;
}

/**
 * Who may have caught a disease from one patient. It follows the patient through every bed, and finds
 * those who shared a room, and the next person in each bed.
 */
export function exposedTo(
  source: Lying[],
  others: Lying[],
  { contagiousFrom, surfaceDays }: { contagiousFrom: number; surfaceDays: number },
): Exposure[] {
  const found = new Map<number, Exposure>();
  const add = (admissionId: number, hours: number, nextInBed: boolean, lastAt: number) => {
    const old = found.get(admissionId);
    found.set(admissionId, {
      admissionId,
      hours: (old?.hours ?? 0) + hours,
      nextInBed: nextInBed || Boolean(old?.nextInBed),
      lastAt: Math.max(lastAt, old?.lastAt ?? 0),
    });
  };
  for (const own of source) {
    if (own.to <= contagiousFrom) continue;
    const here = others.filter(({ roomId, admissionId }) => roomId === own.roomId && admissionId !== own.admissionId);
    for (const one of here) {
      const [from, to] = [Math.max(one.from, own.from, contagiousFrom), Math.min(one.to, own.to)];
      if (to > from) add(one.admissionId, (to - from) / hour, false, to);
    }
    const [next] = here
      .filter(({ bedId, from }) => bedId === own.bedId && from >= own.to)
      .toSorted((one, two) => one.from - two.from);
    if (next && next.from - own.to <= surfaceDays * day) add(next.admissionId, 0, true, next.from);
  }
  return [...found.values()].toSorted(
    (one, two) => Number(two.nextInBed) - Number(one.nextInBed) || two.hours - one.hours,
  );
}

export interface RoomCount {
  roomId: number;
  /** Rooms are compared inside one ward, because an intensive ward has sicker patients. */
  wardId: number;
  nights: number;
  cases: number;
}
export interface HotSpot extends RoomCount {
  expected: number;
  /** The chance of this many cases here if every night in the ward carried the same risk. */
  chance: number;
}
const falseShare = 0.05;
const leastCases = 3;

/** The chance of `least` or more out of `all`, when each one falls here with chance `share`. */
export function atLeast(least: number, all: number, share: number): number {
  let below = 0;
  let logWays = 0;
  for (let count = 0; count < least; count++) {
    if (count) logWays += Math.log((all - count + 1) / count);
    below += Math.exp(logWays + count * Math.log(share) + (all - count) * Math.log1p(-share));
  }
  return Math.max(0, 1 - below);
}

/**
 * Rooms with more cases than their share of the nights explains. Many rooms are tested at once,
 * so the limit gets stricter with their number (Benjamini and Hochberg).
 */
export function hotSpots(rooms: RoomCount[]): HotSpot[] {
  const tested = [...Map.groupBy(rooms, ({ wardId }) => wardId).values()]
    .flatMap((ward) => {
      const used = ward.filter(({ nights }) => nights > 0);
      const nights = used.reduce((sum, one) => sum + one.nights, 0);
      const cases = used.reduce((sum, one) => sum + one.cases, 0);
      // With one room there is nothing to compare with.
      if (used.length < 2 || !cases) return [];
      return used.map((one) => {
        const share = one.nights / nights;
        return { ...one, expected: cases * share, chance: atLeast(one.cases, cases, share) };
      });
    })
    .toSorted((one, two) => one.chance - two.chance);
  let kept = 0;
  for (const [index, { chance }] of tested.entries())
    if (chance <= ((index + 1) / tested.length) * falseShare) kept = index + 1;
  return tested.slice(0, kept).filter(({ cases }) => cases >= leastCases);
}
