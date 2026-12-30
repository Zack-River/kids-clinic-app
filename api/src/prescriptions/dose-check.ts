import type { Route } from '../generated/prisma/enums.js';

/**
 * The dose and allergy check. Pure: the same facts always give the same answer,
 * so it can be tested against a list worked out by hand.
 */
export interface CheckedMedicine {
  route: Route;
  /** The strength is given for this much: 5 for "125 mg / 5 ml", 1 for a tablet. */
  perAmount: number;
  ingredients: { id: number; name: string; familyId: number | null; strengthMg: number }[];
}

export interface CheckedItem {
  medicine?: CheckedMedicine;
  amountPerDose?: number | null;
  timesPerDay: number;
}

export interface Rule {
  ingredientId: number;
  route: Route;
  minAgeDays: number;
  maxAgeDays: number;
  minMgKgDay: number;
  maxMgKgDay: number;
  maxMgDay: number;
  source: string;
}

export interface KnownAllergy {
  substance: string;
  ingredientId: number | null;
  familyId: number | null;
}

/**
 * stop: cannot be prescribed. warn: needs a written reason. note: could not be checked.
 */
export type Level = 'stop' | 'warn' | 'note';

export interface Finding {
  item: number;
  level: Level;
  code:
    | 'allergy'
    | 'over_dose'
    | 'over_daily_limit'
    | 'under_dose'
    | 'age_not_covered'
    | 'no_weight'
    | 'no_rule'
    | 'not_in_list'
    | 'no_amount'
    | 'together'
    | 'never_together'
    | 'already_taking';
  ingredient?: string;
  /** The medicine it does not go with, or that already holds the same ingredient. */
  other?: string;
  /** The last day of a medicine the patient already has. */
  until?: string;
  risk?: { ar: string; en: string };
  /** What was asked and what is allowed, in mg/kg/day or mg/day. */
  value?: number;
  limit?: number;
  source?: string;
}

const local: Route[] = ['TOPICAL', 'INHALED'];
/** Creams and inhalers act where they are used, so they are not added to what is swallowed. */
const sharesTotal = (a: Route, b: Route): boolean => a === b || (!local.includes(a) && !local.includes(b));
const round = (value: number): number => Math.round(value * 100) / 100;
/** Forgives rounding in the last digit, never a real excess. */
const slack = 1e-6;

export function checkItems(facts: {
  items: CheckedItem[];
  weightKg: number | null;
  ageDays: number;
  rules: Rule[];
  allergies: KnownAllergy[];
}): Finding[] {
  const { items, weightKg, ageDays, rules, allergies } = facts;
  const findings: Finding[] = [];

  const doses = items.flatMap(({ medicine, amountPerDose, timesPerDay }, item) =>
    medicine && amountPerDose
      ? medicine.ingredients.map((ingredient) => ({
          item,
          route: medicine.route,
          ingredient,
          mgDay: (amountPerDose / medicine.perAmount) * ingredient.strengthMg * timesPerDay,
        }))
      : [],
  );

  for (const [item, { medicine, amountPerDose }] of items.entries()) {
    if (!medicine) {
      findings.push({ item, level: 'note', code: 'not_in_list' });
      continue;
    }
    for (const ingredient of medicine.ingredients) {
      const hit = allergies.find(
        (allergy) =>
          allergy.ingredientId === ingredient.id ||
          (allergy.familyId !== null && allergy.familyId === ingredient.familyId),
      );
      if (hit) findings.push({ item, level: 'stop', code: 'allergy', ingredient: ingredient.name });
    }
    if (!amountPerDose) findings.push({ item, level: 'note', code: 'no_amount' });
  }

  for (const { item, route, ingredient } of doses) {
    const own = rules.filter((rule) => rule.ingredientId === ingredient.id && rule.route === route);
    if (!own.length) {
      findings.push({ item, level: 'note', code: 'no_rule', ingredient: ingredient.name });
      continue;
    }
    const rule = own.find(({ minAgeDays, maxAgeDays }) => minAgeDays <= ageDays && ageDays < maxAgeDays);
    if (!rule) {
      findings.push({ item, level: 'warn', code: 'age_not_covered', ingredient: ingredient.name });
      continue;
    }

    // The same ingredient in two medicines is one dose for the patient.
    const mgDay = doses
      .filter((dose) => dose.ingredient.id === ingredient.id && sharesTotal(dose.route, route))
      .reduce((total, dose) => total + dose.mgDay, 0);
    const about = { item, level: 'warn' as const, ingredient: ingredient.name, source: rule.source };
    if (mgDay > rule.maxMgDay + slack) {
      findings.push({ ...about, code: 'over_daily_limit', value: round(mgDay), limit: rule.maxMgDay });
    }
    if (!weightKg) {
      findings.push({ item, level: 'warn', code: 'no_weight', ingredient: ingredient.name });
      continue;
    }
    const mgKgDay = mgDay / weightKg;
    if (mgKgDay > rule.maxMgKgDay + slack) {
      findings.push({ ...about, code: 'over_dose', value: round(mgKgDay), limit: rule.maxMgKgDay });
    } else if (mgKgDay < rule.minMgKgDay - slack && mgDay < rule.maxMgDay - slack) {
      // A heavy patient on the daily limit is below the mg/kg range on purpose.
      findings.push({ ...about, code: 'under_dose', value: round(mgKgDay), limit: rule.minMgKgDay });
    }
  }
  return findings;
}

/** A measurable amount at or below the exact one: 0.1 steps under 2, half steps above. */
export function measurable(amount: number): number {
  const step = amount < 2 ? 0.1 : 0.5;
  return Math.max(0.1, Math.round(Math.floor(amount / step + 1e-9) * step * 10) / 10);
}
