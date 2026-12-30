import { searchable } from '../common/arabic.js';
import { illnesses, symptoms } from './known.js';

/** One signed note, already read. */
export interface Past {
  label: string;
  code: string | null;
  has: string[];
  ageYears: number;
  daysAgo: number;
}
/** What the notes of this place taught, small enough to keep in memory. */
export interface Learned {
  notes: number;
  illnesses: {
    key: string;
    nameAr: string;
    nameEn: string;
    code: string | null;
    /** How many signed notes have it. */
    seen: number;
    /** The same, but a note counts half after every `halfLife` days. This is how a season is felt. */
    weight: number;
    ages: number[];
    /** The chance that a note about this illness names each symptom. */
    chances: number[];
  }[];
  other: number[];
}

const ids = symptoms.filter(({ isDanger }) => !isDanger).map(({ id }) => id);
/** The start for a symptom that most patients have, some have, or nearly nobody has. */
const start = { most: 0.55, some: 0.18, rare: 0.02 };
/** The list weighs as much as this many real notes of one illness. */
const listWeight = 12;
/** An illness that is not in the list is learned after this many notes. */
const leastNotes = 8;
const halfLife = 90;
/** The chance of any symptom in an illness that nobody here has seen yet. */
const strange = 0.07;
const otherShare = 0.12;
const ageEnds = [2, 12, 60];
const ageOf = (years: number) => ageEnds.filter((end) => years >= end).length;

const names = new Map(
  illnesses.flatMap((one) =>
    [one.nameAr, one.nameEn, ...one.alike.split('|')].map((name) => [searchable(name), one.code] as const),
  ),
);
/** The illness that a written diagnosis means: by its code first, then by its name. */
export function keyOf(label: string, code: string | null): string {
  const short = code?.trim().toUpperCase().slice(0, 3);
  if (short && illnesses.some((one) => one.code === short)) return short;
  return names.get(searchable(label)) ?? `label:${searchable(label)}`;
}

/** Starts from the list and adds what this place has seen. Notes without a known symptom teach nothing. */
export function learn(notes: Past[]): Learned {
  const useful = notes.filter(({ has }) => has.length);
  const seen = Map.groupBy(useful, ({ label, code }) => keyOf(label, code));
  const chancesFrom = (own: Past[], first: (id: string) => number, weight: number) =>
    ids.map((id) => {
      const with_ = own.filter(({ has }) => has.includes(id)).length;
      return (first(id) * weight + with_) / (weight + own.length);
    });
  const sizes = (own: Past[]) => ({
    seen: own.length,
    weight: own.reduce((sum, { daysAgo }) => sum + 0.5 ** (Math.max(0, daysAgo) / halfLife), 0),
    ages: own.reduce((counts, { ageYears }) => counts.with(ageOf(ageYears), counts[ageOf(ageYears)] + 1), [1, 1, 1, 1]),
  });
  const listed = illnesses.map(({ code, nameAr, nameEn, usual, most, some }) => {
    const own = seen.get(code) ?? [];
    const [mostly, partly] = [most.split(' '), some.split(' ')];
    const first = (id: string) => (mostly.includes(id) ? start.most : partly.includes(id) ? start.some : start.rare);
    const size = sizes(own);
    return {
      ...{ key: code, nameAr, nameEn, code, ...size, weight: size.weight + usual },
      chances: chancesFrom(own, first, listWeight),
    };
  });
  const added = [...seen]
    .filter(([key, own]) => key.startsWith('label:') && own.length >= leastNotes)
    .map(([key, own]) => {
      const name = own[0].label;
      return {
        ...{ key, nameAr: name, nameEn: name, code: own.find(({ code }) => code)?.code ?? null, ...sizes(own) },
        chances: chancesFrom(own, () => start.rare, 2),
      };
    });
  return { notes: useful.length, illnesses: [...listed, ...added], other: ids.map(() => strange) };
}

export interface Seen {
  has: ReadonlySet<string>;
  hasNot: ReadonlySet<string>;
  ageYears: number;
}
export interface Guess {
  key: string;
  nameAr: string;
  nameEn: string;
  code: string | null;
  chance: number;
  seen: number;
  /** The symptoms that speak for it, the strongest first. */
  because: string[];
}

/**
 * Bayes' rule over the symptoms: how usual the illness is here lately, times how well each symptom
 * fits. Symptoms are treated as independent, which makes the raw answer too sure of itself. So the
 * evidence is raised to a power below 1, chosen by measuring, and an unknown illness always competes.
 */
export const softness = 0.8;
export function guess(learned: Learned, { has, hasNot, ageYears }: Seen, soft = softness): Guess[] {
  const known = ids.filter((id) => has.has(id));
  if (!known.length) return [];
  const age = ageOf(ageYears);
  const all = learned.illnesses.reduce((sum, { weight }) => sum + weight, 0);
  const fit = (chances: number[]) =>
    ids.reduce((sum, id, index) => {
      const chance = chances[index];
      if (has.has(id)) return sum + Math.log(chance);
      // A note seldom lists everything that is absent, but "no fever" is certain and counts double.
      return sum + (hasNot.has(id) ? 2 : 1) * Math.log(1 - chance);
    }, 0);
  const rows = learned.illnesses.map((one) => {
    const inAge = one.ages[age] / one.ages.reduce((sum, count) => sum + count, 0);
    return {
      one,
      score:
        Math.log(((1 - otherShare) * one.weight) / all) + Math.log(inAge * one.ages.length) + soft * fit(one.chances),
    };
  });
  const other = Math.log(otherShare) + soft * fit(learned.other);
  const top = Math.max(other, ...rows.map(({ score }) => score));
  const sum = rows.reduce((total, { score }) => total + Math.exp(score - top), Math.exp(other - top));
  return rows
    .map(({ one, score }) => ({
      ...{ key: one.key, nameAr: one.nameAr, nameEn: one.nameEn, code: one.code, seen: one.seen },
      chance: Math.exp(score - top) / sum,
      because: known
        .map((id) => ({ id, times: one.chances[ids.indexOf(id)] / strange }))
        .filter(({ times }) => times > 1.5)
        .toSorted((a, b) => b.times - a.times)
        .map(({ id }) => id),
    }))
    .toSorted((a, b) => b.chance - a.chance);
}

export interface Trial {
  /** Notes that were guessed without having been learned from. */
  notes: number;
  first: number;
  inThree: number;
  /** What naming the most usual illness every time would have reached. */
  always: number;
}

/** Learns from the older notes and guesses the newer ones, as if they had just been written. */
export function tryOut(notes: Past[], most = 300): Trial | null {
  const byAge = notes.filter(({ has }) => has.length).toSorted((one, two) => two.daysAgo - one.daysAgo);
  const newer = byAge.slice(-Math.min(most, Math.floor(byAge.length / 4)));
  if (newer.length < 20) return null;
  const learned = learn(byAge.slice(0, -newer.length));
  const usual = learned.illnesses.reduce((best, one) => (one.seen > best.seen ? one : best));
  const right = { first: 0, inThree: 0, always: 0 };
  for (const note of newer) {
    const key = keyOf(note.label, note.code);
    const place = guess(learned, { has: new Set(note.has), hasNot: new Set(), ageYears: note.ageYears }).findIndex(
      (one) => one.key === key,
    );
    if (place === 0) right.first++;
    if (place >= 0 && place < 3) right.inThree++;
    if (usual.key === key) right.always++;
  }
  return {
    notes: newer.length,
    first: right.first / newer.length,
    inThree: right.inThree / newer.length,
    always: right.always / newer.length,
  };
}
