import type { RoomGuests, RoomKind } from '../generated/prisma/enums.js';

type Sex = 'MALE' | 'FEMALE';

export interface Need {
  id: number;
  departmentId: number;
  roomKind: RoomKind;
  sex: Sex;
  ageYears: number;
  /** 1 is the most urgent. */
  priority: number;
  /** Hours already waited past the expected time. */
  late: number;
}
export interface FreeBed {
  id: number;
  roomId: number;
  departmentId: number;
  kind: RoomKind;
  guests: RoomGuests;
  /** Who already lies in the same room. */
  present: Sex[];
  /** It may still carry a disease. */
  isRisky?: boolean;
}
export interface Placement {
  needId: number;
  bedId: number;
  /** The bed is in another ward, or better than was asked. */
  otherWard: boolean;
  otherKind: boolean;
}

/** Young children share a room, whatever their sex. */
export const mixedUntil = 10;
/** The kinds that may stand in for each kind, with what that wastes. Less care than needed is never offered. */
const standIn: Record<RoomKind, Partial<Record<RoomKind, number>>> = {
  WARD: { WARD: 0, PRIVATE: 8 },
  PRIVATE: { PRIVATE: 0, ISOLATION: 20 },
  INTENSIVE: { INTENSIVE: 0 },
  ISOLATION: { ISOLATION: 0 },
};
const otherWardCost = 12;
const splitsRoom = 0.5;
/** Another ward or a better room is preferred to a bed that may carry a disease, but not to no bed. */
const riskCost = 40;

/** Why a patient may not lie in this room, if so. */
export function whyNot(
  need: Pick<Need, 'roomKind' | 'sex' | 'ageYears'>,
  bed: Pick<FreeBed, 'kind' | 'guests' | 'present'>,
): 'less_care' | 'wrong_guests' | undefined {
  if (standIn[need.roomKind][bed.kind] === undefined) return 'less_care';
  if (need.ageYears < mixedUntil || bed.kind === 'INTENSIVE') return undefined;
  if (bed.guests !== 'ANY' && bed.guests !== need.sex) return 'wrong_guests';
  return bed.present.some((sex) => sex !== need.sex) ? 'wrong_guests' : undefined;
}

/**
 * Pairs rows with columns at the lowest total cost, by the Hungarian method with potentials.
 * Every row gets a column, so there must be at least as many columns. Time grows with rows² × columns.
 */
export function cheapest(cost: number[][]): number[] {
  const rows = cost.length;
  if (!rows) return [];
  const columns = cost[0].length;
  const [rowPrice, columnPrice] = [new Float64Array(rows + 1), new Float64Array(columns + 1)];
  const [rowOf, cameFrom] = [new Int32Array(columns + 1), new Int32Array(columns + 1)];
  for (let row = 1; row <= rows; row++) {
    rowOf[0] = row;
    let column = 0;
    const least = new Float64Array(columns + 1).fill(Infinity);
    const used = new Uint8Array(columns + 1);
    do {
      used[column] = 1;
      const current = rowOf[column];
      let [step, next] = [Infinity, 0];
      for (let other = 1; other <= columns; other++) {
        if (used[other]) continue;
        const reduced = cost[current - 1][other - 1] - rowPrice[current] - columnPrice[other];
        if (reduced < least[other]) {
          least[other] = reduced;
          cameFrom[other] = column;
        }
        if (least[other] < step) [step, next] = [least[other], other];
      }
      for (let other = 0; other <= columns; other++) {
        if (used[other]) {
          rowPrice[rowOf[other]] += step;
          columnPrice[other] -= step;
        } else least[other] -= step;
      }
      column = next;
    } while (rowOf[column]);
    while (column) {
      rowOf[column] = rowOf[cameFrom[column]];
      column = cameFrom[column];
    }
  }
  const answer = Array<number>(rows).fill(-1);
  for (let column = 1; column <= columns; column++) if (rowOf[column]) answer[rowOf[column] - 1] = column - 1;
  return answer;
}

/** Leaving someone without a bed costs more than any detour, and most for the urgent and the late. */
const waitingCost = ({ priority, late }: Need) => 1000 * (6 - priority) + 10 * Math.min(late, 72);

/**
 * The best beds for everyone who waits, seen together. Taking the first good bed for each in turn
 * can leave the last one with none, although a swap would have served them all.
 *
 * An empty shared room can take men or women but not both. When the cheapest answer mixes one, both
 * ways of settling that room are tried, and the cheaper one is kept.
 */
export function assignBeds(needs: Need[], beds: FreeBed[], tries = 64): { placed: Placement[]; cost: number } {
  let left = tries;
  let best: { placed: Placement[]; cost: number } | undefined;

  const solve = (settled: Map<number, Sex>): void => {
    if (left-- <= 0) return;
    const cost = needs.map((need) => [
      ...beds.map((bed) => {
        const sex = settled.get(bed.roomId);
        const present = sex ? [...bed.present, sex] : bed.present;
        if (whyNot(need, { ...bed, present })) return 1e9;
        const other = need.departmentId === bed.departmentId ? 0 : otherWardCost;
        // An empty shared room is worth keeping whole.
        const opens = bed.kind === 'WARD' && !bed.present.length ? splitsRoom : 0;
        return standIn[need.roomKind][bed.kind]! + other + opens + (bed.isRisky ? riskCost : 0);
      }),
      ...needs.map(() => waitingCost(need)),
    ]);
    const answer = cheapest(cost);
    const total = answer.reduce((sum, column, row) => sum + cost[row][column], 0);
    if (best && total >= best.cost) return;

    const rooms = new Map<number, Set<Sex>>();
    for (const [row, column] of answer.entries()) {
      const bed = beds[column];
      if (!bed || bed.kind === 'INTENSIVE' || needs[row].ageYears < mixedUntil) continue;
      rooms.set(bed.roomId, (rooms.get(bed.roomId) ?? new Set()).add(needs[row].sex));
    }
    const mixed = [...rooms].find(([, sexes]) => sexes.size > 1);
    if (mixed) {
      solve(new Map(settled).set(mixed[0], 'FEMALE'));
      solve(new Map(settled).set(mixed[0], 'MALE'));
      return;
    }
    const placed = answer.flatMap((column, row) => {
      const [need, bed] = [needs[row], beds[column]];
      if (!bed) return [];
      const otherWard = need.departmentId !== bed.departmentId;
      return [{ needId: need.id, bedId: bed.id, otherWard, otherKind: need.roomKind !== bed.kind }];
    });
    best = { placed, cost: total };
  };
  solve(new Map());
  return best ?? { placed: [], cost: needs.reduce((sum, need) => sum + waitingCost(need), 0) };
}
