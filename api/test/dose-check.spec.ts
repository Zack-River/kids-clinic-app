import {
  type CheckedItem,
  type CheckedMedicine,
  checkItems,
  measurable,
  type Rule,
} from '../src/prescriptions/dose-check.js';

// Invented limits with round numbers, so every expected answer can be worked out by hand.
const syrup: CheckedMedicine = {
  route: 'ORAL',
  perAmount: 5,
  ingredients: [{ id: 1, name: 'alpha', familyId: null, strengthMg: 100 }],
};
const tablet: CheckedMedicine = {
  route: 'ORAL',
  perAmount: 1,
  ingredients: [{ id: 1, name: 'alpha', familyId: null, strengthMg: 500 }],
};
const suppository: CheckedMedicine = {
  ...tablet,
  route: 'RECTAL',
  ingredients: [{ ...tablet.ingredients[0], strengthMg: 125 }],
};
const cream: CheckedMedicine = { ...syrup, route: 'TOPICAL' };
const mix: CheckedMedicine = {
  route: 'ORAL',
  perAmount: 5,
  ingredients: [
    { id: 1, name: 'alpha', familyId: null, strengthMg: 50 },
    { id: 2, name: 'beta', familyId: 7, strengthMg: 200 },
  ],
};
const alpha: Rule = {
  ingredientId: 1,
  route: 'ORAL',
  minAgeDays: 90,
  maxAgeDays: 4000,
  minMgKgDay: 20,
  maxMgKgDay: 40,
  maxMgDay: 1200,
  source: 's',
};
const rules: Rule[] = [
  alpha,
  { ...alpha, route: 'RECTAL' },
  { ...alpha, ingredientId: 2, minMgKgDay: 10, maxMgKgDay: 50, maxMgDay: 2000 },
];
const give = (medicine: CheckedMedicine | undefined, amountPerDose: number, timesPerDay: number): CheckedItem => ({
  medicine,
  amountPerDose,
  timesPerDay,
});
const check = (
  items: CheckedItem[],
  weightKg: number | null = 10,
  ageDays = 700,
  allergies: Parameters<typeof checkItems>[0]['allergies'] = [],
) => checkItems({ items, weightKg, ageDays, rules, allergies });
const codes = (...input: Parameters<typeof check>) => check(...input).map(({ item, code }) => `${item}:${code}`);

describe('P4-04 the dose check', () => {
  // Syrup holds 20 mg in each ml. For 10 kg the range is 200 to 400 mg a day.
  const safe: [string, CheckedItem[], number, number][] = [
    ['lowest allowed: 200 mg a day', [give(syrup, 2.5, 4)], 10, 700],
    ['middle: 300 mg a day', [give(syrup, 5, 3)], 10, 700],
    ['highest allowed: 400 mg a day', [give(syrup, 5, 4)], 10, 700],
    ['a limit that is not exact in binary: 12.35 kg at 494 mg', [give(syrup, 6.175, 4)], 12.35, 700],
    ['a heavy patient held at the daily limit: 1200 mg for 70 kg', [give(tablet, 0.8, 3)], 70, 3900],
    ['the youngest age covered', [give(syrup, 2, 3)], 5, 90],
    ['two forms that add up to 400 mg', [give(syrup, 2.5, 4), give(syrup, 2.5, 4)], 10, 700],
  ];
  it.each(safe)('passes %s', (_, items, weight, age) => expect(codes(items, weight, age)).toEqual([]));

  const unsafe: [string, CheckedItem[], number | null, number, string[]][] = [
    ['one step over: 420 mg for 10 kg', [give(syrup, 5.25, 4)], 10, 700, ['0:over_dose']],
    ['ten times too much, a slipped point', [give(syrup, 50, 4)], 10, 700, ['0:over_daily_limit', '0:over_dose']],
    ['a tablet for a small patient', [give(tablet, 1, 3)], 10, 700, ['0:over_daily_limit', '0:over_dose']],
    ['the right mg/kg but over the daily limit', [give(tablet, 1, 3)], 40, 3900, ['0:over_daily_limit']],
    ['too little: 180 mg for 10 kg', [give(syrup, 3, 3)], 10, 700, ['0:under_dose']],
    ['a baby younger than the rule', [give(syrup, 1, 3)], 5, 89, ['0:age_not_covered']],
    ['a patient older than the rule', [give(tablet, 1, 2)], 50, 4000, ['0:age_not_covered']],
    ['no weight', [give(syrup, 5, 3)], null, 700, ['0:no_weight']],
    ['a wrong weight unit: 22 lb typed for 10 kg', [give(syrup, 5, 4)], 22, 700, ['0:under_dose']],
    ['too often: every hour', [give(syrup, 2, 24)], 10, 700, ['0:over_dose']],
  ];
  it.each(unsafe)('catches %s', (_, items, weight, age, expected) =>
    expect(codes(items, weight, age)).toEqual(expected),
  );

  it('says what was asked, what is allowed, and whose rule it is', () => {
    expect(check([give(syrup, 6, 4)])[0]).toMatchObject({
      level: 'warn',
      value: 48,
      limit: 40,
      ingredient: 'alpha',
      source: 's',
    });
  });

  it('P4-08 adds the same ingredient from two medicines', () => {
    // Alpha: 300 + 150 mg is 45 mg/kg, over 40. Each medicine alone would pass. Beta in the mix is over too: 60.
    const both = check([give(syrup, 5, 3), give(mix, 5, 3)]);
    expect(both.map(({ item, ingredient, value }) => [item, ingredient, value])).toEqual([
      [0, 'alpha', 45],
      [1, 'alpha', 45],
      [1, 'beta', 60],
    ]);
    expect(codes([give(syrup, 5, 3)])).toEqual([]);
    expect(codes([give(syrup, 5, 3), give(suppository, 1, 2)])).toEqual(['0:over_dose', '1:over_dose']);
  });

  it('P4-08 does not add a cream to what is swallowed', () => {
    expect(codes([give(syrup, 5, 4), give(cream, 5, 4)])).toEqual(['1:no_rule']);
  });

  it('P4-06 stops an ingredient or its family, and nothing else', () => {
    const allergic = (ingredientId: number | null, familyId: number | null) => [
      { substance: 'x', ingredientId, familyId },
    ];
    expect(check([give(mix, 5, 3)], 10, 700, allergic(2, null)).filter(({ level }) => level === 'stop')).toMatchObject([
      { ingredient: 'beta' },
    ]);
    expect(codes([give(mix, 5, 3)], 10, 700, allergic(null, 7))).toContain('0:allergy');
    // Alpha has no family, and neither has this allergy: two blanks are not a match.
    expect(codes([give(syrup, 5, 3)], 10, 700, allergic(null, null))).toEqual([]);
  });

  it('P4-09 says when it could not check', () => {
    expect(check([give(undefined, 5, 3)])).toEqual([{ item: 0, level: 'note', code: 'not_in_list' }]);
    expect(codes([{ medicine: syrup, amountPerDose: null, timesPerDay: 3 }])).toEqual(['0:no_amount']);
    expect(codes([give(cream, 1, 1)])).toEqual(['0:no_rule']);
  });

  it('P4-10 rounds down to an amount a parent can measure', () => {
    expect([0.37, 1.99, 2, 4.99, 7.5, 12.74].map(measurable)).toEqual([0.3, 1.9, 2, 4.5, 7.5, 12.5]);
  });
});
