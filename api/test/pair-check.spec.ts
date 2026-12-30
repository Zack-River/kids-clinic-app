import type { CheckedMedicine } from '../src/prescriptions/dose-check.js';
import {
  checkPairs,
  keysOf,
  pairKey,
  type PairRule,
  possibleKeys,
  type Taken,
} from '../src/prescriptions/pair-check.js';

const medicine = (id: number, familyId: number | null = null, route: CheckedMedicine['route'] = 'ORAL') => ({
  route,
  perAmount: 1,
  ingredients: [{ id, name: `m${id}`, familyId, strengthMg: 1 }],
});
const rule = (key: string, over: Partial<PairRule> = {}): PairRule => ({
  key,
  isForbidden: false,
  daysAfter: 0,
  risk: { ar: 'خطر', en: 'risk' },
  source: 's',
  ...over,
});
const taken = (one: CheckedMedicine, from: number, to: number, over: Partial<Taken> = {}): Taken => ({
  medicine: one,
  name: 'box',
  from,
  to,
  until: '2030-01-01',
  canStop: false,
  ...over,
});
const short = (facts: Parameters<typeof checkPairs>[0]) =>
  checkPairs(facts).map(({ item, level, code, other }) => [item, level, code, other]);

describe('medicines that harm together', () => {
  it('P4-15 the order of a pair makes no difference', () => {
    expect(pairKey({ ingredientId: 12 }, { familyId: 3 })).toBe(pairKey({ familyId: 3 }, { ingredientId: 12 }));
    const items = [medicine(1), medicine(2)].map((one) => ({ medicine: one, days: 3 }));
    const rules = [rule('i1-i2')];
    expect(short({ items, taken: [], rules })).toEqual([[1, 'warn', 'together', 'm1']]);
    expect(short({ items: items.toReversed(), taken: [], rules })).toEqual([[1, 'warn', 'together', 'm2']]);
  });

  it('P4-16 a rule for the ingredient comes before one for its family, and the stricter of two equals wins', () => {
    const items = [medicine(1, 10), medicine(2, 20)].map((one) => ({ medicine: one, days: 3 }));
    const family = rule('f10-f20', { isForbidden: true });
    expect(short({ items, taken: [], rules: [family] })).toEqual([[1, 'stop', 'never_together', 'm1']]);
    expect(short({ items, taken: [], rules: [family, rule('i1-i2')] })).toEqual([[1, 'warn', 'together', 'm1']]);
    const half = [rule('f20-i1'), rule('f10-i2', { isForbidden: true })];
    expect(short({ items, taken: [], rules: half })).toEqual([[1, 'stop', 'never_together', 'm1']]);
  });

  it('P4-17 what is still taken counts, also for days after it ends', () => {
    const items = [{ medicine: medicine(1), days: 5 }];
    const rules = [rule('i1-i2', { daysAfter: 14 })];
    const at = (from: number, to: number) => short({ items, taken: [taken(medicine(2), from, to)], rules }).length;
    expect([at(-10, 2), at(-20, -13.5), at(-20, -14), at(18, 30), at(19, 30)]).toEqual([1, 1, 0, 1, 0]);
  });

  it('P4-17 a forbidden pair stops only when someone here can end the other one', () => {
    const items = [{ medicine: medicine(1), days: 5 }];
    const rules = [rule('i1-i2', { isForbidden: true, daysAfter: 7 })];
    const level = (over: Partial<Taken>, to = 3) =>
      checkPairs({ items, rules, taken: [taken(medicine(2), -5, to, over)] })[0].level;
    expect(level({ canStop: true })).toBe('stop');
    expect(level({ canStop: false })).toBe('warn');
    expect(level({ canStop: true }, -1)).toBe('warn');
  });

  it('P4-15 a cream is only mentioned, and a mix never warns about itself', () => {
    const rules = [rule('i1-i2', { isForbidden: true })];
    const cream = [medicine(1), medicine(2, null, 'TOPICAL')].map((one) => ({ medicine: one, days: 3 }));
    expect(short({ items: cream, taken: [], rules })).toEqual([[1, 'note', 'never_together', 'm1']]);
    const mix = { ...medicine(1), ingredients: [...medicine(1).ingredients, ...medicine(2).ingredients] };
    expect(short({ items: [{ medicine: mix, days: 3 }], taken: [], rules })).toEqual([]);
  });

  it('P4-15 finds what a program finds that compares everything with every rule', () => {
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48_271) % 2_147_483_647) % below;
    let found = 0;
    for (let round = 0; round < 500; round++) {
      const some = (count: number) =>
        Array.from({ length: count }, () => {
          const id = 1 + random(8);
          return medicine(id, id % 3 ? 10 + (id % 3) : null);
        });
      const items = some(1 + random(4)).map((one) => ({ medicine: one, days: 1 + random(10) }));
      const others = some(random(4)).map((one) => {
        const from = random(20) - 15;
        return taken(one, from, from + 1 + random(12), { name: `box${random(1000)}` });
      });
      const sides = [
        ...Array.from({ length: 8 }, (_, id) => ({ ingredientId: id + 1 })),
        { familyId: 11 },
        { familyId: 12 },
      ];
      const rules = new Map(
        Array.from({ length: 12 }, () => {
          const key = pairKey(sides[random(10)], sides[random(10)]);
          return [key, rule(key, { daysAfter: random(5) })] as const;
        }),
      );
      const asked = new Set(
        possibleKeys(
          items.map((one) => one.medicine),
          others.map((one) => one.medicine),
        ),
      );
      const got = checkPairs({ items, taken: others, rules: [...rules.values()].filter(({ key }) => asked.has(key)) })
        .filter(({ code }) => code === 'together')
        .map(({ item, other }) => `${item} ${other}`);

      const expected = new Set<string>();
      for (const [index, item] of items.entries()) {
        const all = [
          ...items
            .slice(0, index)
            .map((one) => ({ ...one, from: 0, to: one.days, name: one.medicine.ingredients[0].name })),
          ...others,
        ];
        for (const other of all) {
          const [one, two] = [item.medicine.ingredients[0], other.medicine.ingredients[0]];
          if (one.id === two.id) continue;
          const matches = (key: string) => {
            const [x, y] = key.split('-');
            const is = (side: string, who: typeof one) => side === `i${who.id}` || side === `f${who.familyId}`;
            return (is(x, one) && is(y, two)) || (is(x, two) && is(y, one));
          };
          const closeness = (key: string) => key.split('-').filter((side) => side.startsWith('i')).length;
          const best = [...rules.values()]
            .filter(({ key }) => matches(key))
            .toSorted((x, y) => closeness(y.key) - closeness(x.key) || y.daysAfter - x.daysAfter)[0];
          if (best && other.from < item.days + best.daysAfter && other.to + best.daysAfter > 0)
            expected.add(`${index} ${other.name}`);
        }
      }
      expect(new Set(got)).toEqual(expected);
      found += expected.size;
    }
    expect(found).toBeGreaterThan(300);
    expect(keysOf({ id: 1, familyId: null }, { id: 2, familyId: null })).toEqual([['i1-i2'], [], []]);
  });
});
