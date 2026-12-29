import type { Consciousness } from '../generated/prisma/enums.js';

export interface Signs {
  respiration: number;
  oxygen: number;
  onOxygen: boolean;
  systolic: number;
  pulse: number;
  consciousness: Consciousness;
  temperatureC: number;
}
export type Danger = 'low' | 'watch' | 'urgent' | 'emergency';

/** Points for the first limit that a value does not pass, or the last points when it passes all. */
const points = (value: number, limits: [upTo: number, points: number][], above: number): number =>
  limits.find(([upTo]) => value <= upTo)?.[1] ?? above;

/**
 * The points of the National Early Warning Score 2 (Royal College of Physicians, 2017), first oxygen scale.
 * It was made for people of 16 and older, so a younger patient has no score.
 */
export function scoreOf(signs: Signs): { score: number; highest: number } {
  const parts = [
    points(
      signs.respiration,
      [
        [8, 3],
        [11, 1],
        [20, 0],
        [24, 2],
      ],
      3,
    ),
    points(
      signs.oxygen,
      [
        [91, 3],
        [93, 2],
        [95, 1],
      ],
      0,
    ),
    signs.onOxygen ? 2 : 0,
    points(
      signs.systolic,
      [
        [90, 3],
        [100, 2],
        [110, 1],
        [219, 0],
      ],
      3,
    ),
    points(
      signs.pulse,
      [
        [40, 3],
        [50, 1],
        [90, 0],
        [110, 1],
        [130, 2],
      ],
      3,
    ),
    signs.consciousness === 'ALERT' ? 0 : 3,
    points(
      signs.temperatureC,
      [
        [35, 3],
        [36, 1],
        [38, 0],
        [39, 1],
      ],
      2,
    ),
  ];
  return { score: parts.reduce((sum, part) => sum + part, 0), highest: Math.max(...parts) };
}

export const scoredFrom = 16;

/** One very bad sign alone also needs a doctor soon, even when the sum is small. */
export const dangerOf = (score: number, highest = 0): Danger =>
  score >= 7 ? 'emergency' : score >= 5 || highest === 3 ? 'urgent' : score >= 1 ? 'watch' : 'low';

/** Hours until the signs should be taken again. */
export const nextAfter: Record<Danger, number> = { low: 12, watch: 5, urgent: 1, emergency: 0.5 };

/** The level that the signs alone would give in emergency, from 1, seen at once, to 5. */
export function adviseLevel(signs: Signs): number {
  if (signs.consciousness === 'UNRESPONSIVE' || signs.oxygen < 85 || signs.systolic < 70) return 1;
  const { score, highest } = scoreOf(signs);
  return { emergency: 2, urgent: 3, watch: 4, low: 5 }[dangerOf(score, highest)];
}
