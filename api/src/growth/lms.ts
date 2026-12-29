/** The LMS method: a skewed distribution at each age, described by three numbers. */
export interface Lms {
  ageDays: number;
  l: number;
  m: number;
  s: number;
}

/** The three numbers at an exact age, on a straight line between the two nearest rows. */
export function lmsAt(rows: Lms[], ageDays: number): Lms | undefined {
  const after = rows.findIndex((row) => row.ageDays >= ageDays);
  if (after < 0) return undefined;
  const high = rows[after];
  if (high.ageDays === ageDays) return high;
  if (after === 0) return undefined;
  const low = rows[after - 1];
  const part = (ageDays - low.ageDays) / (high.ageDays - low.ageDays);
  const between = (key: 'l' | 'm' | 's') => low[key] + (high[key] - low[key]) * part;
  return { ageDays, l: between('l'), m: between('m'), s: between('s') };
}

export const zScore = ({ l, m, s }: Lms, value: number): number =>
  l === 0 ? Math.log(value / m) / s : ((value / m) ** l - 1) / (l * s);

export const valueAt = ({ l, m, s }: Lms, z: number): number =>
  l === 0 ? m * Math.exp(s * z) : m * (1 + l * s * z) ** (1 / l);

/** The share of patients below a z-score, from 0 to 100 (Abramowitz and Stegun 26.2.17). */
export function percentile(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail =
    (Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI)) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return 100 * (z > 0 ? 1 - tail : tail);
}

/** z for the lines drawn on the chart. */
export const lines = { p3: -1.880794, p15: -1.036433, p50: 0, p85: 1.036433, p97: 1.880794 };
