export interface PastSurgery {
  procedureId: number;
  surgeonId: number;
  booked: number;
  minutes: number;
}
export interface Length {
  /** Half of such surgeries end before this. */
  usual: number;
  /** The spread, as a share: the standard deviation of the logarithm. */
  spread: number;
}

const trust = 5;
const usualSpread = 0.25;

/**
 * How long surgeries really take, beside what was booked. Each procedure leans on the hospital's
 * average until it has a past of its own, and each surgeon leans on the procedure.
 * Ratios are compared as logarithms, because a surgery can run far over but never far under.
 */
export class Durations {
  private readonly groups = new Map<string, { count: number; sum: number; squares: number }>();

  constructor(past: PastSurgery[]) {
    for (const { procedureId, surgeonId, booked, minutes } of past) {
      if (minutes < 3 || booked < 3) continue;
      const ratio = Math.log(minutes / booked);
      // A forgotten "left the theatre" says nothing about the surgery.
      if (Math.abs(ratio) > 2) continue;
      for (const key of ['all', `${procedureId}`, `${procedureId}:${surgeonId}`]) {
        const group = this.groups.get(key) ?? { count: 0, sum: 0, squares: 0 };
        group.count++;
        group.sum += ratio;
        group.squares += ratio * ratio;
        this.groups.set(key, group);
      }
    }
  }

  of(procedureId: number, surgeonId: number, booked: number): Length {
    let [mean, variance] = [0, usualSpread ** 2];
    for (const key of ['all', `${procedureId}`, `${procedureId}:${surgeonId}`]) {
      const group = this.groups.get(key);
      if (!group) continue;
      const own = group.sum / group.count;
      const share = group.count / (group.count + trust);
      const around = Math.max(0, group.squares / group.count - own * own);
      mean += share * (own - mean);
      variance += share * (around - variance);
    }
    return { usual: booked * Math.exp(mean), spread: Math.max(0.05, Math.sqrt(variance)) };
  }
}
