import { randomFrom } from '../src/day/random.js';
import { driftOf } from '../src/warnings/growth-drift.js';
import { chanceOfAtLeast, risesOf } from '../src/warnings/illness-rise.js';
import { stockNeed } from '../src/warnings/stock-need.js';
import { normal } from './world.js';

describe('the early warnings', () => {
  const measured = (random: () => number, slope: number, count = 6) =>
    Array.from({ length: count }, (_, index) => ({
      ageDays: 300 + index * 55,
      z: 0.2 + slope * index + 0.15 * normal(random),
    }));

  it('P10-12 finds a patient who leaves the curve, and says when the outer curve is reached', () => {
    const drift = driftOf([0, -0.3, -0.55, -0.9, -1.2].map((z, index) => ({ ageDays: 300 + index * 60, z })))!;
    expect(drift.change).toBeLessThan(-1);
    expect(drift.reachesAtDays).toBeGreaterThan(540);
    expect(drift.reachesAtDays).toBeLessThan(720);
  });

  it('P10-12 one wrong weight makes no warning and hides none', () => {
    const steady = [0, 0.05, -2.5, 0.02, -0.04, 0.03].map((z, index) => ({ ageDays: 300 + index * 60, z }));
    expect(driftOf(steady)).toBeUndefined();
    const falling = [0, -0.3, 1.5, -0.9, -1.2, -1.5].map((z, index) => ({ ageDays: 300 + index * 60, z }));
    expect(driftOf(falling)?.change).toBeLessThan(-1);
  });

  it('P10-12 few healthy patients are called, and most falling ones are', () => {
    const random = randomFrom(8);
    const share = (slope: number) =>
      Array.from({ length: 500 }, () => driftOf(measured(random, slope))).filter(Boolean).length / 500;
    expect(share(0)).toBeLessThan(0.02);
    expect(share(-0.25)).toBeGreaterThan(0.9);
  });

  it('P10-12 says nothing from two points or a few weeks', () => {
    expect(driftOf([])).toBeUndefined();
    expect(driftOf([0, 1].map((z, index) => ({ ageDays: index * 200, z })))).toBeUndefined();
    expect(driftOf([0, 1, 2].map((z, index) => ({ ageDays: index * 10, z })))).toBeUndefined();
  });

  it('P10-13 the chance of a count is a true chance', () => {
    expect(chanceOfAtLeast(0, 5, 0.1)).toBe(1);
    // With a long past the uncertainty goes away, and the count is a plain Poisson: 1 - e^-2 (1 + 2 + 2).
    expect(chanceOfAtLeast(3, 200_000, 2 / 200_000)).toBeCloseTo(1 - 5 * Math.exp(-2), 3);
  });

  it('P10-13 finds a real rise, but not a busy week or two cases of something rare', () => {
    const before = { label: 'cold', recent: 10, before: 80 };
    expect(risesOf([{ label: 'stomach', recent: 14, before: 24 }, before], 40, 320).map(({ label }) => label)).toEqual([
      'stomach',
    ]);
    expect(risesOf([{ ...before, recent: 20 }], 80, 320)).toEqual([]);
    expect(risesOf([{ label: 'rare', recent: 2, before: 0 }, before], 40, 320)).toEqual([]);
    expect(risesOf([before], 0, 320)).toEqual([]);
  });

  it('P10-13 a clinic where nothing changes is seldom warned', () => {
    const random = randomFrom(12);
    const poisson = (mean: number) => {
      let count = 0;
      for (let left = random(); left > Math.exp(-mean); left *= random()) count++;
      return count;
    };
    let warned = 0;
    for (let week = 0; week < 400; week++) {
      const counts = [0.5, 1, 2, 4, 6, 8].map((mean, index) => {
        let earlier = 0;
        for (let one = 0; one < 8; one++) earlier += poisson(mean);
        return { label: String(index), recent: poisson(mean), before: earlier };
      });
      if (risesOf(counts, 40, 320).length) warned++;
    }
    expect(warned / 400).toBeLessThan(0.08);
  });

  it('P10-14 orders enough for almost every case, and names what will expire', () => {
    const due = Array.from({ length: 20 }, (_, index) => ({ day: index * 2 }));
    const need = stockNeed(due, [{ id: 1, batchNumber: 'A', lasts: 200, left: 6 }], 0.8, 60);
    expect(need.likely).toBeGreaterThan(12);
    expect(need.shortChance).toBeGreaterThan(0.99);
    expect(need.order).toBeGreaterThan(need.likely - 6);
    expect(need.order).toBeLessThanOrEqual(14);
    expect(need.emptyOn).toBeGreaterThan(5);

    const calm = stockNeed(due.slice(0, 3), [{ id: 1, batchNumber: 'B', lasts: 60, left: 25 }], 0.8, 60);
    expect(calm).toMatchObject({ shortChance: 0, order: 0 });
    expect(calm.emptyOn).toBeUndefined();
    expect(calm.wasted[0]).toMatchObject({ batchNumber: 'B', lasts: 60 });
    expect(calm.wasted[0].count).toBeGreaterThanOrEqual(22);

    // Due on days 0, 2 and 4, nine days late on average: the exact chance that one comes after day 30.
    const inTime = [31, 29, 27].map((late) => 1 - 0.8 * Math.exp(-late / 9));
    const late = stockNeed(due.slice(0, 3), [{ id: 1, batchNumber: 'C', lasts: 30, left: 25 }], 0.8, 60);
    expect(late.shortChance).toBeCloseTo(1 - inTime.reduce((all, one) => all * one, 1), 1);
  });
});
