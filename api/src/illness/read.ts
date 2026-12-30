import { searchable } from '../common/arabic.js';
import { type Symptom, symptoms } from './known.js';

export interface Reading {
  has: Set<string>;
  /** Written down as absent, such as "no fever". */
  hasNot: Set<string>;
}

/** Words that may stand between the parts of a symptom: "pain in the ear". */
const between = '(?: (?:في|من|عند|ب|مع|شديد|شديده|خفيف|بسيط|the|in|of|with|severe|mild))*';
const the = '(?:و|ف)?(?:ب|ل)?(?:ال|ل)?';
const ending = '(?:ه|ها|ي|ين|ات|s)?';

const pattern = (words: string): string =>
  words
    .split('|')
    .map((phrase) =>
      searchable(phrase)
        .split(' ')
        .map((word) => (/[a-z]/.test(word) ? word : the + word))
        .join(`${between} `),
    )
    .join('|');

const readers = symptoms.map((one: Symptom) => ({
  one,
  find: new RegExp(`(?<= )(?:${pattern(one.words.join('|'))})${ending}(?= )`, 'g'),
}));

const no =
  /(?<= )(?:و)?(?:لا يوجد|لا توجد|لا يعاني من|لا تعاني من|لا يشكو من|لا تشكو من|بدون|من غير|مفيش|ما فيش|مافيش|ليس|بلا|no|not|without|denies|no history of)(?= )/g;
/** Two symptoms under one "no": "no fever or cough". */
const also = /^(?: (?:او|ولا|or|nor|اي|any|his|her|him|لديه|لديها|عنده|عندها))* $/;

/**
 * Finds the symptoms in what a doctor wrote, in Arabic, Egyptian or English. Each part between two
 * stops is read alone, so a "no" never reaches the next part.
 */
export function readSymptoms(text: string): Reading {
  const reading: Reading = { has: new Set(), hasNot: new Set() };
  for (const piece of text.split(/[.,،؛;:\n؟?!]| but | لكن | بس /i)) {
    const line = ` ${searchable(piece)} `;
    if (line.length < 4) continue;
    const found = readers
      .flatMap(({ one, find }) =>
        [...line.matchAll(find)].map((match) => ({ id: one.id, from: match.index, to: match.index + match[0].length })),
      )
      .toSorted((one, two) => one.from - two.from || two.to - one.to);
    // A danger may hold a "no" of its own, such as "no urine", so it is matched before any "no" is read.
    const stops = [...line.matchAll(no)]
      .map((match) => match.index + match[0].length)
      .filter((end) => !found.some(({ from, to }) => from < end && end < to));
    const refused = new Set<number>();
    for (const [index, one] of found.entries()) {
      const before = found
        .slice(0, index)
        .filter(({ to }) => to <= one.from)
        .at(-1);
      const isRefused =
        stops.some((end) => end <= one.from && also.test(line.slice(end, one.from))) ||
        (before !== undefined &&
          refused.has(found.indexOf(before)) &&
          / (?:او|ولا|or|nor) $/.test(line.slice(before.to, one.from)));
      if (isRefused) refused.add(index);
      (isRefused ? reading.hasNot : reading.has).add(one.id);
    }
  }
  // Said once and denied once: what was said counts.
  for (const id of reading.has) reading.hasNot.delete(id);
  return reading;
}
