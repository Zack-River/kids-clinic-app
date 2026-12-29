import type { PastVisit } from '../src/day/replay.js';
import type { VisitType } from '../src/generated/prisma/enums.js';

/** An invented clinic whose habits are known exactly, so a prediction can be compared with the truth. */
export interface World {
  /** The usual length of each type, and how much it varies (the spread of its logarithm). */
  minutes: Partial<Record<VisitType, number>>;
  spread: number;
  missed: number;
  /** Most families come this many minutes before their time, give or take. */
  early: number;
  arrivalSpread: number;
  visits: number;
  slot: number;
  walkIns: number;
}

export const usualWorld: World = {
  minutes: { ROUTINE: 17, FOLLOW_UP: 9 },
  spread: 0.4,
  missed: 0.12,
  early: 5,
  arrivalSpread: 9,
  visits: 18,
  slot: 15,
  walkIns: 2,
};

export const opensAt = 600;

export function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

export interface RealVisit extends PastVisit {
  comes: boolean;
  by: number;
  length: number;
}

/** One day as it really went: the doctor takes the patients in the order they come. */
export function realDay(world: World, index: number, random: () => number): RealVisit[] {
  const day = new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
  const base = index * 1440;
  const one = (place: number, isWalkIn: boolean): RealVisit => {
    const type: VisitType = random() < 0.35 ? 'FOLLOW_UP' : 'ROUTINE';
    const length = Math.max(2, world.minutes[type]! * Math.exp(world.spread * normal(random) - world.spread ** 2 / 2));
    const booked = isWalkIn
      ? base + opensAt + Math.floor(random() * world.visits * world.slot)
      : base + opensAt + place * world.slot;
    const by = isWalkIn ? 0 : Math.max(-30, -world.early + world.arrivalSpread * normal(random));
    const comes = isWalkIn || random() >= world.missed;
    return {
      id: index * 100 + place,
      doctorId: 1,
      type,
      day,
      booked,
      bookedLength: world.slot,
      isWalkIn,
      comes,
      by,
      length,
    };
  };
  const visits = [
    ...Array.from({ length: world.visits }, (_, place) => one(place, false)),
    ...Array.from({ length: world.walkIns }, (_, place) => one(world.visits + place, true)),
  ];
  play(visits, base + opensAt);
  return visits;
}

/** Writes down when each patient came, went in and left, for a doctor who is free from a given minute. */
export function play(visits: RealVisit[], free: number): void {
  const present = visits.filter(({ comes }) => comes).toSorted((a, b) => a.booked + a.by - b.booked - b.by);
  for (const visit of present) {
    visit.arrived = visit.booked + visit.by;
    visit.called = Math.max(free, visit.arrived);
    visit.done = visit.called + visit.length;
    free = visit.done;
  }
}
