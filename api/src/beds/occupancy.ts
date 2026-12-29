/** With this many past stays, the ward's own past counts as much as the usual curve. */
const trust = 12;
const usualDays = 3;

/** The chance that a stay lasts longer than some days, from past stays and a usual curve behind them. */
export function survival(pastDays: number[]): (days: number) => number {
  const sorted = Float64Array.from(pastDays).sort();
  return (days) => {
    if (days <= 0) return 1;
    let [low, high] = [0, sorted.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle] > days) high = middle;
      else low = middle + 1;
    }
    return (sorted.length - low + trust * Math.exp(-days / usualDays)) / (sorted.length + trust);
  };
}

/** The chance of each count, when every one of them comes with its own chance. Exact. */
export function countChances(chances: number[]): Float64Array {
  const counts = new Float64Array(chances.length + 1);
  counts[0] = 1;
  for (const [index, chance] of chances.entries()) {
    for (let count = index + 1; count > 0; count--)
      counts[count] = counts[count] * (1 - chance) + counts[count - 1] * chance;
    counts[0] *= 1 - chance;
  }
  return counts;
}

/** Adds people who come by themselves, at a known average. */
export function withArrivals(counts: Float64Array, mean: number): Float64Array {
  if (mean <= 0) return counts;
  const most = Math.ceil(mean + 6 * Math.sqrt(mean) + 6);
  const poisson = new Float64Array(most + 1);
  poisson[0] = Math.exp(-mean);
  for (let count = 1; count <= most; count++) poisson[count] = (poisson[count - 1] * mean) / count;
  const sum = new Float64Array(counts.length + most);
  for (const [one, chance] of counts.entries()) {
    if (chance < 1e-12) continue;
    for (let count = 0; count <= most; count++) sum[one + count] += chance * poisson[count];
  }
  return sum;
}

export interface Ward {
  beds: number;
  /** Days each patient has been in, up to now. */
  inside: number[];
  /** Days from now until each planned patient comes. */
  planned: number[];
  /** Unplanned admissions in one day, on average. */
  perDay: number;
  pastDays: number[];
}
export interface WardDay {
  /** Days from now. */
  ahead: number;
  expected: number;
  /** Eight of ten days end between these two. */
  low: number;
  high: number;
  /** The chance that more need a bed than there are. */
  fullChance: number;
}

/** How full a ward will be. Each patient may still be in with their own chance, so the spread is honest. */
export function forecast({ beds, inside, planned, perDay, pastDays }: Ward, days = 14): WardDay[] {
  const stays = survival(pastDays);
  return Array.from({ length: days }, (_, index) => {
    const ahead = index + 1;
    const chances = [
      ...inside.map((been) => stays(been + ahead) / stays(been)),
      ...planned.filter((from) => from <= ahead).map((from) => stays(ahead - from)),
    ];
    let arrivals = 0;
    for (let ago = 0; ago < ahead; ago++) arrivals += perDay * stays(ago + 0.5);
    const counts = withArrivals(countChances(chances), arrivals);

    const at = (share: number) => {
      let sum = 0;
      return counts.findIndex((chance) => (sum += chance) >= share - 1e-12);
    };
    return {
      ahead,
      expected: Math.round(10 * (chances.reduce((sum, chance) => sum + chance, 0) + arrivals)) / 10,
      low: at(0.1),
      high: at(0.9),
      fullChance: counts.slice(beds + 1).reduce((sum, chance) => sum + chance, 0),
    };
  });
}
