import { liveGap, type Need, planCatchUp, type Problem, setAside, visitWorth } from '../src/vaccines/catch-up.js';
import { randomFrom } from '../src/day/random.js';

const costOf = ({ visits, late }: { visits: number; late: number }) => visits * visitWorth + late;

/** Tries every way to give the doses, day by day. Slow, but too simple to be wrong. */
function everyWay({ today, needs, lastLive, isOpen }: Problem, lastDay: number): number {
  const known = new Map<string, number>();
  const from = (day: number, next: number[], last: (number | undefined)[], live?: number): number => {
    if (next.every((place, index) => place === needs[index].doses.length)) return 0;
    if (day > lastDay) return Infinity;
    // Two pasts that allow the same days from now on are one case.
    const opens = needs.map(({ doses }, index) => {
      const dose = doses[next[index]];
      return dose ? Math.max(day, dose.due, last[index] === undefined ? day : last[index] + dose.gap) : '-';
    });
    const leftLive = needs.some(({ isLive, doses }, index) => isLive && next[index] < doses.length);
    const key = [day, next, opens, leftLive && live !== undefined ? Math.max(day, live + liveGap) : '-'].join('|');
    const found = known.get(key);
    if (found !== undefined) return found;
    let best = from(day + 1, next, last, live);
    if (isOpen(day)) {
      const ready = needs.flatMap((need, index) => {
        const dose = need.doses[next[index]];
        if (!dose || day < dose.due) return [];
        if (last[index] !== undefined && day < last[index] + dose.gap) return [];
        if (need.isLive && live !== undefined && day < live + liveGap) return [];
        return [index];
      });
      for (let some = 1; some < 2 ** ready.length; some++) {
        const given = ready.filter((_, place) => some & (2 ** place));
        const late = given.reduce((sum, index) => sum + day - needs[index].doses[next[index]].due, 0);
        const wasLive = given.some((index) => needs[index].isLive);
        const rest = from(
          day + 1,
          next.map((place, index) => place + Number(given.includes(index))),
          last.map((one, index) => (given.includes(index) ? day : one)),
          wasLive ? day : live,
        );
        best = Math.min(best, visitWorth + late + rest);
      }
    }
    known.set(key, best);
    return best;
  };
  return from(
    today,
    needs.map(() => 0),
    needs.map(({ last }) => last),
    lastLive,
  );
}

describe('the vaccine planner', () => {
  it('P10-09 finds the same cost as trying every way, on 200 invented patients', () => {
    const random = randomFrom(4);
    const below = (count: number) => Math.floor(random() * count);
    for (let patient = 0; patient < 200; patient++) {
      // Three vaccines at once have too many ways to try with long gaps, so those are shorter.
      const vaccines = 1 + below(3);
      const longest = vaccines === 3 ? 6 : 24;
      const needs: Need[] = Array.from({ length: vaccines }, (_, vaccineId) => {
        let due = below(longest) - longest / 2;
        return {
          vaccineId,
          isLive: random() < 0.6,
          last: random() < 0.5 ? -1 - below(20) : undefined,
          doses: Array.from({ length: 1 + below(2) }, (__, index) => {
            due += index ? 3 + below(longest) : 0;
            return { doseNumber: index + 1, due, gap: 3 + below(longest) };
          }),
        };
      });
      const problem: Problem = {
        today: 0,
        needs,
        lastLive: random() < 0.4 ? -1 - below(25) : undefined,
        isOpen: (day) => ![5, 6].includes(day % 7),
      };
      const found = planCatchUp(problem);
      expect(found.isProven).toBe(true);
      expect(costOf({ visits: found.visits.length, late: found.late })).toBe(everyWay(problem, 100));
      expect(costOf(found.plain)).toBeGreaterThanOrEqual(costOf({ visits: found.visits.length, late: found.late }));
    }
  });

  it('P10-10 waits a few days to save a visit, but not many', () => {
    const need = (vaccineId: number, due: number): Need => ({
      vaccineId,
      isLive: false,
      doses: [{ doseNumber: 1, due, gap: 28 }],
    });
    const plan = (apart: number) =>
      planCatchUp({ today: 0, needs: [need(1, 0), need(2, apart)], isOpen: () => true }).visits;
    expect(plan(6).map(({ day }) => day)).toEqual([6]);
    expect(plan(6)[0].doses.map(({ why }) => why)).toEqual(['joined', 'age']);
    expect(plan(40).map(({ day }) => day)).toEqual([0, 40]);
  });

  it('P10-10 a patient with nothing missing needs no plan, and a long card is still planned at once', () => {
    expect(planCatchUp({ today: 0, needs: [], isOpen: () => true }).visits).toEqual([]);
    const needs: Need[] = Array.from({ length: 9 }, (_, vaccineId) => ({
      vaccineId,
      isLive: vaccineId % 3 === 0,
      doses: [0, 60, 120, 365].map((due, index) => ({
        doseNumber: index + 1,
        due: due + vaccineId * 9 - 200,
        gap: 28,
      })),
    }));
    const started = performance.now();
    const found = planCatchUp({ today: 0, needs, isOpen: (day) => day % 7 !== 5 });
    expect(performance.now() - started).toBeLessThan(3000);
    expect(found.visits.flatMap(({ doses }) => doses)).toHaveLength(36);
  });

  it('P10-10 ends when the clinic never opens', () => {
    const needs: Need[] = [{ vaccineId: 1, isLive: true, doses: [{ doseNumber: 1, due: 0, gap: 28 }] }];
    expect(planCatchUp({ today: 0, needs, isOpen: () => false }).visits).toHaveLength(1);
  });

  it('P10-10 sets aside the batch that expires first and is still good that day', () => {
    const dose = (doseNumber: number) => ({ vaccineId: 1, doseNumber, why: 'age' as const, late: 0 });
    const held = setAside(
      [
        { day: 0, doses: [dose(1)] },
        { day: 40, doses: [dose(2)] },
        { day: 80, doses: [dose(3)] },
      ],
      [
        { id: 1, vaccineId: 1, batchNumber: 'late', expiresOn: 60, left: 1 },
        { id: 2, vaccineId: 1, batchNumber: 'soon', expiresOn: 10, left: 5 },
      ],
    );
    expect([...held].map(([key, { batchNumber }]) => [key, batchNumber])).toEqual([
      ['1:1', 'soon'],
      ['1:2', 'late'],
    ]);
  });
});
