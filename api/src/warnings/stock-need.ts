import { randomFrom } from '../day/random.js';

export interface Expected {
  /** Days from today. */
  day: number;
}
export interface HeldBatch {
  id: number;
  batchNumber: string;
  /** Days from today to its last good day. */
  lasts: number;
  left: number;
}
export interface StockNeed {
  /** Doses patients are due, and doses likely to be given. */
  due: number;
  likely: number;
  /** The chance that a patient comes and nothing is left. */
  shortChance: number;
  /** The first day when that is more likely than not. */
  emptyOn?: number;
  /** Doses to order so that 95 of 100 simulated periods run out of nothing. */
  order: number;
  /** Doses that will most likely expire unused, by batch. */
  wasted: { batchNumber: string; count: number; lasts: number }[];
}

const runs = 400;
const quantileOf = (values: number[], share: number) =>
  values.toSorted((one, two) => one - two)[Math.min(values.length - 1, Math.floor(values.length * share))];

/**
 * Plays the coming weeks many times: each due patient comes with some chance, some days after the
 * date, and gets a dose from the batch that expires first.
 */
export function stockNeed(due: Expected[], batches: HeldBatch[], comes: number, horizon: number, seed = 1): StockNeed {
  const random = randomFrom(seed);
  const order = batches.toSorted((one, two) => one.lasts - two.lasts);
  const [given, missing, firstMissing]: [number[], number[], number[]] = [[], [], []];
  const wasted = order.map((): number[] => []);
  for (let run = 0; run < runs; run++) {
    const days: number[] = [];
    for (const { day } of due) {
      // Most families come within two weeks of the date, a few much later.
      const at = Math.max(0, day) + Math.floor(-Math.log(1 - random()) * 9);
      if (random() < comes && at <= horizon) days.push(at);
    }
    days.sort((one, two) => one - two);
    const left = order.map((batch) => batch.left);
    let short = 0;
    let first = Infinity;
    for (const day of days) {
      const found = order.findIndex((batch, index) => batch.lasts >= day && left[index] > 0);
      if (found >= 0) left[found]--;
      else if (!short++) first = day;
    }
    given.push(days.length);
    missing.push(short);
    firstMissing.push(first);
    for (const [index, batch] of order.entries()) if (batch.lasts <= horizon) wasted[index].push(left[index]);
  }
  const emptyOn = quantileOf(firstMissing, 0.5);
  return {
    due: due.length,
    likely: quantileOf(given, 0.5),
    shortChance: missing.filter(Boolean).length / runs,
    ...(Number.isFinite(emptyOn) && { emptyOn }),
    order: quantileOf(missing, 0.95),
    wasted: order.flatMap(({ batchNumber, lasts }, index) => {
      const count = wasted[index].length ? quantileOf(wasted[index], 0.5) : 0;
      return count ? [{ batchNumber, count, lasts }] : [];
    }),
  };
}
