import type { CheckedMedicine, Finding } from './dose-check.js';

/**
 * Finds medicines that harm together. Pure: the same facts always give the same answer.
 * Each rule has a key made of its two sides, so only the keys a patient's medicines can form are looked up,
 * however many rules there are.
 */
export interface PairRule {
  key: string;
  isForbidden: boolean;
  /** The harm can go on this long after the last dose. */
  daysAfter: number;
  risk: { ar: string; en: string };
  source: string;
}

export interface Taken {
  medicine: CheckedMedicine;
  /** As written on the box. */
  name: string;
  /** Days from now. Below zero is in the past. */
  from: number;
  to: number;
  until: string;
  /** Someone here can still stop it. What a family has at home is only known from the paper. */
  canStop: boolean;
}

type Ingredient = Pick<CheckedMedicine['ingredients'][number], 'id' | 'familyId'>;
export interface Side {
  ingredientId?: number | null;
  familyId?: number | null;
}

const sideKey = ({ ingredientId, familyId }: Side): string => (ingredientId ? `i${ingredientId}` : `f${familyId}`);
/** The same for both orders. */
export const pairKey = (one: Side, two: Side): string => [sideKey(one), sideKey(two)].sort().join('-');

/** Every rule that could speak of two ingredients, the closest first. */
export function keysOf(one: Ingredient, two: Ingredient): string[][] {
  const [a, b] = [{ ingredientId: one.id }, { ingredientId: two.id }];
  const [familyA, familyB] = [one.familyId && { familyId: one.familyId }, two.familyId && { familyId: two.familyId }];
  return [
    [pairKey(a, b)],
    [familyB && pairKey(a, familyB), familyA && pairKey(familyA, b)].filter((key) => typeof key === 'string'),
    familyA && familyB ? [pairKey(familyA, familyB)] : [],
  ];
}

/** Every key the medicines can form, to ask the database for just those rules. */
export function possibleKeys(items: CheckedMedicine[], taken: CheckedMedicine[]): string[] {
  const found = new Set<string>();
  for (const [index, item] of items.entries()) {
    for (const other of [...items.slice(0, index), ...taken]) {
      for (const one of item.ingredients) {
        for (const two of other.ingredients) for (const key of keysOf(one, two).flat()) found.add(key);
      }
    }
  }
  return [...found];
}

/** A rule for the ingredient itself comes before one for its family. Between equals, the stricter one. */
function ruleFor(one: Ingredient, two: Ingredient, rules: Map<string, PairRule>): PairRule | undefined {
  for (const keys of keysOf(one, two)) {
    const [first] = keys
      .flatMap((key) => rules.get(key) ?? [])
      .toSorted((x, y) => Number(y.isForbidden) - Number(x.isForbidden) || y.daysAfter - x.daysAfter);
    if (first) return first;
  }
  return undefined;
}

const actsLocally = ({ route }: CheckedMedicine): boolean => route === 'TOPICAL' || route === 'INHALED';

export function checkPairs(facts: {
  items: { medicine?: CheckedMedicine; days: number }[];
  taken: Taken[];
  rules: PairRule[];
}): Finding[] {
  const { items, taken } = facts;
  const rules = new Map(facts.rules.map((rule) => [rule.key, rule]));
  const findings: Finding[] = [];

  for (const [item, { medicine, days }] of items.entries()) {
    if (!medicine) continue;
    const seen = new Set<string>();
    const compare = (other: CheckedMedicine, from: number, to: number, about: Partial<Finding>, canStop: boolean) => {
      for (const one of medicine.ingredients) {
        for (const two of other.ingredients) {
          if (one.id === two.id) continue;
          const rule = ruleFor(one, two, rules);
          if (!rule || from >= days + rule.daysAfter || to + rule.daysAfter <= 0) continue;
          const label = about.other ?? two.name;
          if (seen.has(`${rule.key} ${label}`)) continue;
          seen.add(`${rule.key} ${label}`);
          // Too little of a cream or an inhaler reaches the blood to stop anyone, so it is only mentioned.
          const isMild = actsLocally(medicine) || actsLocally(other);
          findings.push({
            item,
            level: isMild ? 'note' : rule.isForbidden && canStop ? 'stop' : 'warn',
            code: rule.isForbidden ? 'never_together' : 'together',
            ingredient: one.name,
            ...about,
            other: label,
            risk: rule.risk,
            source: rule.source,
          });
        }
      }
    };

    // Two lines of one prescription are reported once, on the later line.
    for (const other of items.slice(0, item)) if (other.medicine) compare(other.medicine, 0, other.days, {}, true);
    for (const other of taken) {
      const { name, until, from, to } = other;
      // Once stopped, only time helps. So a doctor may go on with a written reason.
      compare(other.medicine, from, to, { other: name, until }, other.canStop && to > 0);
      if (from >= days || to <= 0) continue;
      const shared = medicine.ingredients.find(({ id }) => other.medicine.ingredients.some((two) => two.id === id));
      if (shared)
        findings.push({ item, level: 'note', code: 'already_taking', ingredient: shared.name, other: name, until });
    }
  }
  return findings;
}
