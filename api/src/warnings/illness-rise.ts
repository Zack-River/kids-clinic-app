export interface IllnessCount {
  label: string;
  /** Cases in the days looked at, and in the weeks before them. */
  recent: number;
  before: number;
}

export interface Rise extends IllnessCount {
  expected: number;
  /** The chance of this many cases if nothing had changed. */
  chance: number;
}

/** Warnings allowed to be false, out of all warnings. */
const falseShare = 0.05;
const leastCases = 4;

const logGamma = (value: number): number => {
  // Stirling's series, after moving the value up to where it is exact enough.
  let shift = 0;
  let x = value;
  while (x < 8) shift += Math.log(x++);
  const over = 1 / (x * x);
  return (
    (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + (1 / 12 - over * (1 / 360 - over / 1260)) / x - shift
  );
};

/**
 * The chance of `cases` or more this week, after `before` cases in the weeks before.
 * The true rate is not known, only guessed from those cases, and a small clinic guesses badly.
 * So the count follows a Poisson rate that is itself uncertain: a negative binomial.
 */
export function chanceOfAtLeast(cases: number, before: number, share: number): number {
  const shape = before + 0.5;
  const step = share / (1 + share);
  let below = 0;
  for (let count = 0; count < cases; count++) {
    below += Math.exp(
      logGamma(shape + count) -
        logGamma(shape) -
        logGamma(count + 1) +
        shape * Math.log(1 - step) +
        count * Math.log(step),
    );
  }
  return Math.max(0, 1 - below);
}

/**
 * Illnesses seen more often than the clinic's own past explains. `share` compares the visits of
 * both periods, so a busy week alone is no outbreak. Many illnesses are tested at once, so the
 * limit gets stricter with their number (Benjamini and Hochberg).
 */
export function risesOf(counts: IllnessCount[], recentVisits: number, beforeVisits: number): Rise[] {
  if (!recentVisits || !beforeVisits) return [];
  const share = recentVisits / beforeVisits;
  const tested = counts
    .map((one) => ({
      ...one,
      expected: one.before * share,
      chance: chanceOfAtLeast(one.recent, one.before, share),
    }))
    .toSorted((one, two) => one.chance - two.chance);
  let kept = 0;
  for (const [index, { chance }] of tested.entries())
    if (chance <= ((index + 1) / tested.length) * falseShare) kept = index + 1;
  return tested.slice(0, kept).filter(({ recent }) => recent >= leastCases);
}
