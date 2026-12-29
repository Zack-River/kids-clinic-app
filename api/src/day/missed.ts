import type { VisitType } from '../generated/prisma/enums.js';

export interface PastBooking {
  patientId: number;
  type: VisitType;
  startsAt: Date;
  bookedAt: Date;
  byParent: boolean;
  /** Minutes after midnight at the clinic. */
  minute: number;
  missed: boolean;
}
export type Booking = Omit<PastBooking, 'missed'>;

/** With this many visits, a patient's own past counts as much as the clinic's average. */
const trust = 6;
/** Pulls every weight toward zero, so a few visits cannot make a strong claim. */
const ridge = 4;
const needed = { visits: 120, missed: 12 };

const logit = (share: number) => Math.log(share / (1 - share));
const chanceOf = (score: number) => 1 / (1 + Math.exp(-score));

/** Solves a small set of equations by elimination. */
function solve(matrix: number[][], right: number[]): number[] {
  const rows = matrix.map((row, index) => [...row, right[index]]);
  const size = rows.length;
  for (let column = 0; column < size; column++) {
    let best = column;
    for (let row = column + 1; row < size; row++)
      if (Math.abs(rows[row][column]) > Math.abs(rows[best][column])) best = row;
    [rows[column], rows[best]] = [rows[best], rows[column]];
    for (let row = column + 1; row < size; row++) {
      const part = rows[row][column] / rows[column][column];
      for (let cell = column; cell <= size; cell++) rows[row][cell] -= part * rows[column][cell];
    }
  }
  const answer = Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row--) {
    let sum = rows[row][size];
    for (let cell = row + 1; cell < size; cell++) sum -= rows[row][cell] * answer[cell];
    answer[row] = sum / rows[row][row];
  }
  return answer;
}

/** Logistic regression by Newton's method. The first weight belongs to the constant and is left free. */
export function fit(facts: number[][], missed: boolean[]): number[] {
  const size = facts[0].length;
  let weights = Array<number>(size).fill(0);
  for (let round = 0; round < 25; round++) {
    const slope = weights.map((weight, index) => (index ? -ridge * weight : 0));
    const curve = weights.map((_, row) => weights.map((__, cell) => (row === cell ? (row ? ridge : 1e-6) : 0)));
    for (const [index, fact] of facts.entries()) {
      const chance = chanceOf(fact.reduce((sum, value, cell) => sum + value * weights[cell], 0));
      const spread = Math.max(chance * (1 - chance), 1e-6);
      for (let row = 0; row < size; row++) {
        slope[row] += fact[row] * (Number(missed[index]) - chance);
        for (let cell = 0; cell < size; cell++) curve[row][cell] += spread * fact[row] * fact[cell];
      }
    }
    const step = solve(curve, slope);
    weights = weights.map((weight, index) => weight + step[index]);
    if (Math.max(...step.map(Math.abs)) < 1e-6) break;
  }
  return weights;
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** Whether some errors are smaller than others by more than luck would often give. */
function isClearlyLess(errors: number[], others: number[]): boolean {
  const gains = others.map((other, index) => other - errors[index]);
  const gain = mean(gains);
  const doubt = Math.sqrt(mean(gains.map((one) => (one - gain) ** 2)) / gains.length);
  return gain > 1.3 * doubt;
}

/**
 * The chance that a booked patient does not come. It learns from the clinic's own past, and is
 * tried first on the newest quarter of it. Unless it clearly beats the plain average there, the
 * average is used. The same holds for the patient's own past, when that alone is enough.
 */
export class MissedModel {
  private readonly history = new Map<number, { visits: number; missed: number }>();
  private readonly average: number;
  private weights?: number[];
  private usesHistory = true;
  /** How the way that was chosen and the average did on the newest quarter, when there was enough to tell. */
  readonly trial?: { visits: number; error: number; averageError: number };

  constructor(past: PastBooking[]) {
    const ordered = past.toSorted((one, two) => one.startsAt.getTime() - two.startsAt.getTime());
    const total = ordered.filter(({ missed }) => missed).length;
    this.average = (total + 1) / (ordered.length + 12);

    // Each visit is described only by what was known before it.
    const shares: number[] = [];
    const facts = ordered.map((visit) => {
      const fact = this.factsOf(visit);
      shares.push(this.shareOf(visit.patientId));
      const known = this.history.get(visit.patientId) ?? { visits: 0, missed: 0 };
      this.history.set(visit.patientId, { visits: known.visits + 1, missed: known.missed + Number(visit.missed) });
      return fact;
    });
    const missed = ordered.map((visit) => visit.missed);
    if (ordered.length < needed.visits || total < needed.missed) return;

    const cut = Math.floor(ordered.length * 0.75);
    const weights = fit(facts.slice(0, cut), missed.slice(0, cut));
    const share = missed.slice(0, cut).filter(Boolean).length / cut;
    const errorsOf = (chances: number[]) => chances.map((chance, index) => (chance - Number(missed[cut + index])) ** 2);
    const learned = errorsOf(facts.slice(cut).map((fact) => this.score(fact, weights)));
    const own = errorsOf(shares.slice(cut));
    const plain = errorsOf(shares.slice(cut).map(() => share));

    this.usesHistory = isClearlyLess(own, plain);
    if (isClearlyLess(learned, plain)) this.weights = fit(facts, missed);
    const chosen = this.weights ? learned : this.usesHistory ? own : plain;
    this.trial = { visits: plain.length, error: mean(chosen), averageError: mean(plain) };
  }

  get learned(): boolean {
    return this.weights !== undefined;
  }

  chance(visit: Booking): number {
    const plain = this.usesHistory ? this.shareOf(visit.patientId) : this.average;
    const chance = this.weights ? this.score(this.factsOf(visit), this.weights) : plain;
    return Math.min(0.9, Math.max(0.01, chance));
  }

  private score = (fact: number[], weights: number[]) =>
    chanceOf(fact.reduce((sum, value, index) => sum + value * weights[index], 0));

  private shareOf(patientId: number): number {
    const { visits, missed } = this.history.get(patientId) ?? { visits: 0, missed: 0 };
    return (missed + trust * this.average) / (visits + trust);
  }

  private factsOf(visit: Booking): number[] {
    const ahead = Math.max(0, (visit.startsAt.getTime() - visit.bookedAt.getTime()) / 86_400_000);
    return [
      1,
      logit(this.shareOf(visit.patientId)) - logit(this.average),
      this.history.has(visit.patientId) ? 0 : 1,
      Math.log1p(ahead) - 1,
      Number(visit.byParent),
      Number(visit.type === 'FOLLOW_UP'),
      Number(visit.type === 'VACCINATION'),
      (visit.minute - 780) / 180,
    ];
  }
}
