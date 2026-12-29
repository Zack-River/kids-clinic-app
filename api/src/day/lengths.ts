import type { VisitType } from '../generated/prisma/enums.js';

export interface PastLength {
  doctorId: number;
  type: VisitType;
  minutes: number;
  /** How long it was booked for. Left out, it was one slot. */
  booked?: number;
}

/** With this many visits of its own, a group counts as much as the wider group behind it. */
const trust = 8;
/** Shapes the booked length into a spread, for a clinic with no finished visits yet. */
const guess = [0.5, 0.65, 0.8, 0.9, 1, 1.05, 1.15, 1.3, 1.6, 2.1];

/**
 * How long visits really take. A draw comes from this doctor's visits of the same type.
 * The fewer of those there are, the more often it comes from all of the doctor's visits,
 * then from the whole clinic, then from the booked length. What is kept is the share of the booked
 * length, so an hour for a root canal is not guessed from quarters of an hour.
 */
export class Lengths {
  private readonly groups = new Map<string, number[]>();

  constructor(
    past: PastLength[],
    private readonly slotMinutes = 15,
  ) {
    for (const { doctorId, type, minutes, booked = slotMinutes } of past) {
      // A visit left open over lunch says nothing about the visit.
      if (minutes < 1 || minutes > Math.max(120, 3 * booked)) continue;
      const share = minutes / booked;
      for (const key of [`${doctorId}:${type}`, `${doctorId}`, 'all']) {
        const group = this.groups.get(key);
        if (group) group.push(share);
        else this.groups.set(key, [share]);
      }
    }
  }

  draw(doctorId: number, type: VisitType, random: () => number, booked = this.slotMinutes): number {
    for (const key of [`${doctorId}:${type}`, `${doctorId}`, 'all']) {
      const group = this.groups.get(key);
      if (group && random() < group.length / (group.length + trust))
        return booked * group[Math.floor(random() * group.length)];
    }
    return booked * guess[Math.floor(random() * guess.length)];
  }

  /** What is left of a visit that has already lasted some minutes. Only longer visits can still be running. */
  left(doctorId: number, type: VisitType, lasted: number, random: () => number, booked = this.slotMinutes): number {
    for (let attempt = 0; attempt < 25; attempt++) {
      const length = this.draw(doctorId, type, random, booked);
      if (length > lasted) return length - lasted;
    }
    return 2 + random() * 0.4 * Math.min(lasted, 30);
  }
}
