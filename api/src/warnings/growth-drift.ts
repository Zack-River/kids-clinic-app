/** One measurement as a z-score: how far from the middle for that age and sex. */
export interface GrowthPoint {
  ageDays: number;
  z: number;
}

export interface Drift {
  /** The change in z over the time looked at. Below zero is a fall. */
  change: number;
  from: number;
  to: number;
  days: number;
  points: number;
  /** The age at which the line would reach the outer curve, if nothing changes. */
  reachesAtDays?: number;
}

/** Two of the curves on a growth chart lie about this far apart. */
export const oneCurve = 0.67;
/** The 3rd and 97th percentile. */
const outer = 1.88;
const window = 400;
const least = { points: 3, days: 60 };
/** What a scale, clothes and a moving patient add to one measurement, in z. */
const noise = 0.18;

const median = (values: number[]): number => {
  const sorted = values.toSorted((one, two) => one - two);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * Tells whether a patient leaves their own curve. The line is the median of the slopes between
 * every two points (Theil and Sen), so one wrong weight cannot make it or hide it. The change
 * counts when it is a whole curve, and more than the measuring itself could explain.
 */
export function driftOf(all: GrowthPoint[]): Drift | undefined {
  const sorted = all.toSorted((one, two) => one.ageDays - two.ageDays);
  const last = sorted.at(-1);
  if (!last) return undefined;
  const points = sorted.filter(({ ageDays }) => ageDays >= last.ageDays - window);
  const days = last.ageDays - points[0].ageDays;
  if (points.length < least.points || days < least.days) return undefined;

  const slopes: number[] = [];
  for (let one = 0; one < points.length; one++) {
    for (let two = one + 1; two < points.length; two++) {
      const apart = points[two].ageDays - points[one].ageDays;
      if (apart > 0) slopes.push((points[two].z - points[one].z) / apart);
    }
  }
  const slope = median(slopes);
  const level = median(points.map(({ ageDays, z }) => z - slope * ageDays));
  const at = (ageDays: number) => level + slope * ageDays;
  const change = slope * days;

  const middle = points.reduce((sum, { ageDays }) => sum + ageDays, 0) / points.length;
  const spread = Math.sqrt(points.reduce((sum, { ageDays }) => sum + (ageDays - middle) ** 2, 0));
  const scatter = median(points.map(({ ageDays, z }) => Math.abs(z - at(ageDays)))) * 1.4826;
  const doubt = (Math.max(noise, scatter) / spread) * days;
  if (Math.abs(change) < oneCurve || Math.abs(change) < 1.96 * doubt) return undefined;

  const edge = change < 0 ? -outer : outer;
  const now = at(last.ageDays);
  const isInside = Math.abs(now) < outer;
  const away = (edge - now) / slope;
  return {
    change,
    from: at(points[0].ageDays),
    to: now,
    days,
    points: points.length,
    ...(isInside && away < 365 && { reachesAtDays: Math.round(last.ageDays + away) }),
  };
}
