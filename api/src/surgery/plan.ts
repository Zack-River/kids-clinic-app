import { randomFrom } from '../day/random.js';
import type { Length } from './durations.js';

/** All times are minutes on one clock, so nothing here knows about days or time zones. */
export interface Busy {
  start: number;
  end: number;
}
export interface Opening {
  theatreId: number;
  /** Which day of the plan, from 0. */
  day: number;
  open: number;
  close: number;
  turnover: number;
  departmentId: number;
}
export interface Waiting {
  id: number;
  patientId: number;
  /** The surgeon first, then the team. */
  people: number[];
  equipment: number[];
  length: Length;
  /** The plan's day on which it should be done at the latest. Below 0, it is late already. */
  wanted: number;
  /** How much one day late matters. */
  weight: number;
  /** The order in which requests came. */
  asked: number;
}
export interface World {
  openings: Opening[];
  theatreBusy: Map<number, Busy[]>;
  personBusy: Map<number, Busy[]>;
  patientBusy: Map<number, Busy[]>;
  equipmentBusy: Map<number, Busy[]>;
  /** How many of each machine there are. */
  equipmentCount: Map<number, number>;
}
export interface Place {
  id: number;
  theatreId: number;
  day: number;
  start: number;
  end: number;
}
export interface Plan {
  places: Place[];
  left: number[];
  cost: number;
}

/** Seven of ten surgeries end within the time that is booked for them. */
const bookedShare = 0.524;
/** Eight of ten theatre days must end on time, also when several surgeries in it run over. */
const dayShare = 0.842;
const grid = 5;
const upTo = (minutes: number) => Math.ceil(minutes / grid - 1e-9) * grid;

export const bookedMinutes = ({ usual, spread }: Length) => upTo(usual * Math.exp(bookedShare * spread));
/** Mean and variance of a length whose logarithm is normal. */
function moments({ usual, spread }: Length): [mean: number, variance: number] {
  const mean = usual * Math.exp(spread ** 2 / 2);
  return [mean, mean ** 2 * (Math.exp(spread ** 2) - 1)];
}

const hits = (a: Busy, start: number, end: number) => a.start < end && start < a.end;

/** Copies are made only of the lists that a try really changes. */
class Board {
  private readonly own = new Map<string, Busy[]>();
  private readonly sums = new Map<string, [mean: number, variance: number]>();

  constructor(private readonly world: World) {}

  private base = (kind: string, id: number): Busy[] =>
    (kind === 't'
      ? this.world.theatreBusy
      : kind === 'p'
        ? this.world.personBusy
        : kind === 's'
          ? this.world.patientBusy
          : this.world.equipmentBusy
    ).get(id) ?? [];
  private list = (kind: string, id: number): Busy[] => this.own.get(kind + id) ?? this.base(kind, id);

  /** The first start in this opening at which everything is free, or nothing. */
  first(one: Waiting, opening: Opening, minutes: number): number | undefined {
    const { theatreId, open, close, turnover } = opening;
    const [mean, variance] = this.sums.get(`${theatreId}:${opening.day}`) ?? [0, 0];
    const own = moments(one.length);
    // The theatre's own list decides the day's risk. What was booked before counts as its booked time.
    if (variance + own[1] > 0) {
      const before = this.base('t', theatreId).filter((busy) => hits(busy, open, close));
      const fixed = before.reduce((sum, { start, end }) => sum + end - start + turnover, 0);
      const planned = this.list('t', theatreId).filter((busy) => hits(busy, open, close)).length - before.length;
      const total = fixed + mean + own[0] + planned * turnover;
      if (total + dayShare * Math.sqrt(variance + own[1]) > close - open) return undefined;
    }
    const lists = [...one.people.map((id) => this.list('p', id)), this.list('s', one.patientId)];
    const theatre = this.list('t', theatreId);
    let start = upTo(open);
    for (let guard = 0; guard < 500; guard++) {
      const end = start + minutes;
      if (end > close) return undefined;
      let next = start;
      for (const busy of theatre) {
        if (hits(busy, start - turnover, end + turnover)) next = Math.max(next, busy.end + turnover);
      }
      for (const list of lists) for (const busy of list) if (hits(busy, start, end)) next = Math.max(next, busy.end);
      for (const id of one.equipment) {
        const using = this.list('e', id).filter((busy) => hits(busy, start, end));
        const count = this.world.equipmentCount.get(id) ?? 0;
        if (!count) return undefined;
        if (using.length >= count) next = Math.max(next, Math.min(...using.map((busy) => busy.end)));
      }
      if (next === start) return start;
      start = upTo(next);
    }
    return undefined;
  }

  put(one: Waiting, opening: Opening, start: number, end: number): void {
    const add = (kind: string, id: number) => this.own.set(kind + id, [...this.list(kind, id), { start, end }]);
    add('t', opening.theatreId);
    for (const id of one.people) add('p', id);
    add('s', one.patientId);
    for (const id of one.equipment) add('e', id);
    const key = `${opening.theatreId}:${opening.day}`;
    const [mean, variance] = this.sums.get(key) ?? [0, 0];
    const own = moments(one.length);
    this.sums.set(key, [mean + own[0], variance + own[1]]);
  }
}

/** A day late grows worse the longer it lasts. */
const lateCost = ({ weight, wanted }: Waiting, day: number) => weight * Math.max(0, day - wanted) ** 1.5;

/** Puts surgeries down one after another, each at its best place given those before it. */
function build(world: World, order: Waiting[], days: number, isPlain: boolean): Plan {
  const board = new Board(world);
  const plan: Plan = { places: [], left: [], cost: 0 };
  for (const one of order) {
    const minutes = bookedMinutes(one.length);
    let best: { opening: Opening; start: number; cost: number } | undefined;
    for (const opening of world.openings) {
      // Days are in order, so later ones cannot do better once this day alone costs more.
      const least = lateCost(one, opening.day) + 0.02 * one.weight * opening.day;
      if (best && (isPlain ? opening.day > best.opening.day : least >= best.cost)) break;
      const start = board.first(one, opening, minutes);
      if (start === undefined) continue;
      const cost = least + (0.01 * (start - opening.open)) / 60;
      if (!best || cost < best.cost) best = { opening, start, cost };
    }
    if (!best) {
      plan.left.push(one.id);
      plan.cost += lateCost(one, days + 2) + 3 * one.weight;
      continue;
    }
    const { opening, start, cost } = best;
    board.put(one, opening, start, start + minutes);
    plan.places.push({ id: one.id, theatreId: opening.theatreId, day: opening.day, start, end: start + minutes });
    plan.cost += cost;
  }
  return plan;
}

/** What most lists do today: requests in the order they came, each at the first place that is free. */
export function firstCome(world: World, waiting: Waiting[], days: number): Plan {
  return build(
    world,
    waiting.toSorted((one, two) => one.asked - two.asked),
    days,
    true,
  );
}

/**
 * Looks for a better order by small changes: it moves or swaps surgeries, builds the whole plan again,
 * and at first also accepts slightly worse ones, so it can leave a poor corner (simulated annealing).
 * Every plan it looks at keeps every rule, because only building decides the places.
 */
export function planSurgeries(world: World, waiting: Waiting[], days: number, seed = 1, effort = 1_200_000): Plan {
  const sorted = { ...world, openings: world.openings.toSorted((one, two) => one.day - two.day) };
  const plain = firstCome(sorted, waiting, days);
  if (waiting.length < 2) return plain;
  const starts = [
    waiting.toSorted((one, two) => one.wanted - two.wanted || two.weight - one.weight),
    waiting.toSorted((one, two) => two.weight - one.weight || one.wanted - two.wanted),
    waiting.toSorted((one, two) => two.weight / two.length.usual - one.weight / one.length.usual),
  ];
  let order = starts[0];
  let current = build(sorted, order, days, false);
  for (const start of starts.slice(1)) {
    const plan = build(sorted, start, days, false);
    if (plan.cost < current.cost) [order, current] = [start, plan];
  }
  let best = current.cost <= plain.cost ? current : plain;

  const random = randomFrom(seed);
  const rounds = Math.min(2000, Math.floor(effort / (waiting.length * sorted.openings.length + 1)));
  let heat = 0.05 * Math.max(1, current.cost);
  const cooling = 0.001 ** (1 / Math.max(1, rounds));
  for (let round = 0; round < rounds && best.cost > 0; round++, heat *= cooling) {
    const next = [...order];
    const from = Math.floor(random() * next.length);
    const to = Math.floor(random() * next.length);
    if (random() < 0.5) [next[from], next[to]] = [next[to], next[from]];
    else next.splice(to, 0, ...next.splice(from, 1));
    const plan = build(sorted, next, days, false);
    if (plan.cost > current.cost && random() >= Math.exp((current.cost - plan.cost) / heat)) continue;
    [order, current] = [next, plan];
    if (plan.cost < best.cost) best = plan;
  }
  return best;
}
