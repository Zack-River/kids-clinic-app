import { assignBeds, cheapest, type FreeBed, type Need, whyNot } from '../src/beds/assign.js';
import { countChances, forecast, survival } from '../src/beds/occupancy.js';
import { nightsOf, shareOf } from '../src/bills/bills.service.js';
import { randomFrom } from '../src/day/random.js';
import { rank } from '../src/emergency/emergency.service.js';
import { Prisma } from '../src/generated/prisma/client.js';
import { flagOf } from '../src/orders/orders.service.js';
import { Durations, type Length } from '../src/surgery/durations.js';
import { type Busy, firstCome, type Opening, planSurgeries, type Waiting, type World } from '../src/surgery/plan.js';
import { adviseLevel, dangerOf, scoreOf, type Signs } from '../src/ward/score.js';
import { dueTimes } from '../src/ward/ward.service.js';

/** The cheapest way found by trying them all. Slow, and certain. */
function byTryingAll(cost: number[][], row = 0, used = new Set<number>()): number {
  if (row === cost.length) return 0;
  return Math.min(
    ...cost[row].map((price, column) =>
      used.has(column) ? Infinity : price + byTryingAll(cost, row + 1, new Set(used).add(column)),
    ),
  );
}

describe('phase 13: the best beds', () => {
  const need = (over: Partial<Need>): Need => ({
    id: 1,
    departmentId: 1,
    roomKind: 'WARD',
    sex: 'MALE',
    ageYears: 40,
    priority: 3,
    late: 0,
    ...over,
  });
  const bed = (over: Partial<FreeBed>): FreeBed => ({
    id: 1,
    roomId: 1,
    departmentId: 1,
    kind: 'WARD',
    guests: 'ANY',
    present: [],
    ...over,
  });

  it('P13-05 pairs patients and beds at the same cost as trying every way', () => {
    const random = randomFrom(3);
    for (let round = 0; round < 300; round++) {
      const rows = 1 + Math.floor(random() * 5);
      const columns = rows + Math.floor(random() * 3);
      const cost = Array.from({ length: rows }, () => Array.from({ length: columns }, () => Math.floor(random() * 50)));
      const answer = cheapest(cost);
      expect(new Set(answer).size).toBe(rows);
      expect(answer.reduce((sum, column, row) => sum + cost[row][column], 0)).toBe(byTryingAll(cost));
    }
  });

  it('P13-05 serves everyone where taking turns would leave one without a bed', () => {
    // The first could take either bed. Only the men's room is open to the second.
    const needs = [need({ id: 1, sex: 'MALE', priority: 1, ageYears: 5 }), need({ id: 2, sex: 'MALE', priority: 4 })];
    const beds = [bed({ id: 10, roomId: 1, guests: 'MALE' }), bed({ id: 11, roomId: 2, guests: 'FEMALE' })];
    const { placed } = assignBeds(needs, beds);
    expect(placed.map(({ needId, bedId }) => [needId, bedId])).toEqual([
      [1, 11],
      [2, 10],
    ]);
  });

  it('P13-06 never mixes men and women in a shared room, and never gives less care than needed', () => {
    const random = randomFrom(9);
    for (let round = 0; round < 60; round++) {
      const needs = Array.from({ length: 6 }, (_, id) =>
        need({
          id,
          sex: random() < 0.5 ? 'MALE' : 'FEMALE',
          roomKind: random() < 0.2 ? 'INTENSIVE' : 'WARD',
          priority: 1 + Math.floor(random() * 5),
        }),
      );
      const beds = Array.from({ length: 8 }, (_, id) =>
        bed({ id, roomId: Math.floor(id / 3), kind: id > 5 ? 'INTENSIVE' : 'WARD' }),
      );
      const { placed } = assignBeds(needs, beds);
      const rooms = new Map<number, Set<string>>();
      for (const { needId, bedId } of placed) {
        const [who, where] = [needs[needId], beds[bedId]];
        expect(whyNot(who, where)).toBeUndefined();
        if (where.kind === 'WARD') rooms.set(where.roomId, (rooms.get(where.roomId) ?? new Set()).add(who.sex));
      }
      for (const sexes of rooms.values()) expect(sexes.size).toBe(1);
      expect(new Set(placed.map(({ bedId }) => bedId)).size).toBe(placed.length);
    }
    expect(whyNot(need({ roomKind: 'INTENSIVE' }), bed({}))).toBe('less_care');
    expect(whyNot(need({ sex: 'FEMALE' }), bed({ present: ['MALE'] }))).toBe('wrong_guests');
    expect(whyNot(need({ sex: 'FEMALE', ageYears: 4 }), bed({ present: ['MALE'] }))).toBeUndefined();
  });

  it('P13-07 counts the chances exactly', () => {
    const counts = countChances([0.5, 0.2]);
    expect([...counts].map((chance) => Math.round(chance * 1000) / 1000)).toEqual([0.4, 0.5, 0.1]);
    const stays = survival([]);
    expect(stays(0)).toBe(1);
    expect(stays(3)).toBeCloseTo(Math.exp(-1), 5);
  });

  it('P13-07 eight of ten real days fall inside the forecast of a ward', () => {
    const random = randomFrom(21);
    const length = () => -4 * Math.log(1 - random());
    const poisson = (mean: number) => {
      let [count, product] = [0, random()];
      while (product > Math.exp(-mean)) [count, product] = [count + 1, product * random()];
      return count;
    };
    const pastDays = Array.from({ length: 400 }, length);
    let [within, days] = [0, 0];
    for (let round = 0; round < 250; round++) {
      const inside = Array.from({ length: 20 }, () => 0);
      const leave = inside.map(length);
      const arrivals = Array.from({ length: 6 }, (_, day) =>
        Array.from({ length: poisson(5) }, () => day + random()).map((from) => ({ from, to: from + length() })),
      ).flat();
      for (const { ahead, low, high } of forecast({ beds: 30, inside, planned: [], perDay: 5, pastDays }, 6)) {
        const stayed = leave.filter((left) => left > ahead).length;
        const came = arrivals.filter(({ from, to }) => from <= ahead && to > ahead).length;
        days++;
        if (stayed + came >= low && stayed + came <= high) within++;
      }
    }
    expect(within / days).toBeGreaterThan(0.76);
    expect(within / days).toBeLessThan(0.93);
  });
});

describe('phase 13: the early-warning score', () => {
  const well: Signs = {
    respiration: 16,
    oxygen: 98,
    onOxygen: false,
    systolic: 120,
    pulse: 75,
    consciousness: 'ALERT',
    temperatureC: 37,
  };

  it('P13-08 gives the points of the published table at every edge', () => {
    const points = (over: Partial<Signs>) => scoreOf({ ...well, ...over }).score;
    expect(points({})).toBe(0);
    const edges: [keyof Signs, [number, number][]][] = [
      [
        'respiration',
        [
          [8, 3],
          [9, 1],
          [11, 1],
          [12, 0],
          [20, 0],
          [21, 2],
          [24, 2],
          [25, 3],
        ],
      ],
      [
        'oxygen',
        [
          [91, 3],
          [92, 2],
          [93, 2],
          [94, 1],
          [95, 1],
          [96, 0],
        ],
      ],
      [
        'systolic',
        [
          [90, 3],
          [91, 2],
          [100, 2],
          [101, 1],
          [110, 1],
          [111, 0],
          [219, 0],
          [220, 3],
        ],
      ],
      [
        'pulse',
        [
          [40, 3],
          [41, 1],
          [50, 1],
          [51, 0],
          [90, 0],
          [91, 1],
          [110, 1],
          [111, 2],
          [130, 2],
          [131, 3],
        ],
      ],
      [
        'temperatureC',
        [
          [35, 3],
          [35.1, 1],
          [36, 1],
          [36.1, 0],
          [38, 0],
          [38.1, 1],
          [39, 1],
          [39.1, 2],
        ],
      ],
    ];
    for (const [sign, values] of edges)
      for (const [value, expected] of values)
        expect([sign, value, points({ [sign]: value })]).toEqual([sign, value, expected]);
    expect(points({ onOxygen: true })).toBe(2);
    expect(points({ consciousness: 'CONFUSED' })).toBe(3);
  });

  it('P13-08 calls for help at the right sums, and for one very bad sign', () => {
    expect([dangerOf(0), dangerOf(4), dangerOf(5), dangerOf(7), dangerOf(3, 3)]).toEqual([
      'low',
      'watch',
      'urgent',
      'emergency',
      'urgent',
    ]);
    expect([
      adviseLevel(well),
      adviseLevel({ ...well, consciousness: 'UNRESPONSIVE' }),
      adviseLevel({ ...well, pulse: 135 }),
    ]).toEqual([5, 1, 3]);
  });

  it('P13-09 works out when each dose is due', () => {
    const at = (hour: number) => new Date(Date.UTC(2030, 0, 1, hour));
    const order = { startsAt: at(8), endsAt: at(32), stoppedAt: null, everyHours: 8 };
    expect(dueTimes(order, at(0).getTime(), at(100).getTime()).map((time) => new Date(time).getUTCHours())).toEqual([
      8, 16, 0,
    ]);
    expect(dueTimes({ ...order, stoppedAt: at(10) }, at(0).getTime(), at(100).getTime())).toHaveLength(1);
    expect(dueTimes(order, at(9).getTime(), at(16).getTime())).toEqual([at(16).getTime()]);
  });
});

describe('phase 14: the plan of the theatres', () => {
  const exact = (minutes: number): Length => ({ usual: minutes, spread: 0.0001 });
  const opening = (theatreId: number, day: number): Opening => ({
    theatreId,
    day,
    departmentId: 1,
    open: day * 1440 + 480,
    close: day * 1440 + 960,
    turnover: 20,
  });
  const world = (over: Partial<World> = {}): World => ({
    openings: [opening(1, 0), opening(2, 0), opening(1, 1), opening(2, 1), opening(1, 2), opening(2, 2)],
    theatreBusy: new Map(),
    personBusy: new Map(),
    patientBusy: new Map(),
    equipmentBusy: new Map(),
    equipmentCount: new Map([[1, 1]]),
    ...over,
  });
  const wait = (id: number, over: Partial<Waiting> = {}): Waiting => ({
    id,
    patientId: id,
    people: [id % 4],
    equipment: id % 3 ? [] : [1],
    length: { usual: 60 + (id % 5) * 20, spread: 0.2 },
    wanted: id % 3,
    weight: id % 7 ? 1 : 5,
    asked: id,
    ...over,
  });
  const clash = (list: Busy[], gap = 0) =>
    list
      .toSorted((a, b) => a.start - b.start)
      .some((one, index, all) => index > 0 && one.start < all[index - 1].end + gap);

  it('P14-04 never books a theatre, a person or a machine twice, and leaves time to clean', () => {
    for (const seed of [1, 2, 3]) {
      const busy = [{ start: 600, end: 700 }];
      const place = world({ theatreBusy: new Map([[1, busy]]), personBusy: new Map([[1, busy]]) });
      const waiting = Array.from({ length: 24 }, (_, id) => wait(id + 1));
      const { places, left } = planSurgeries(place, waiting, 3, seed, 60_000);
      expect(places.length + left.length).toBe(24);
      const of = (test: (one: Waiting) => boolean) => places.filter(({ id }) => test(waiting[id - 1]));
      for (const theatre of [1, 2])
        expect(
          clash([...places.filter(({ theatreId }) => theatreId === theatre), ...(theatre === 1 ? busy : [])], 20),
        ).toBe(false);
      for (const who of [0, 1, 2, 3])
        expect(clash([...of(({ people }) => people.includes(who)), ...(who === 1 ? busy : [])])).toBe(false);
      expect(clash(of(({ equipment }) => equipment.length > 0))).toBe(false);
      for (const { start, end, day } of places) expect(start >= day * 1440 + 480 && end <= day * 1440 + 960).toBe(true);
    }
  });

  it('P14-05 is never worse than first come, first served, and finds an order that is on time', () => {
    // Three long ones came first and can wait. A short one is due on the first day.
    const single = world({ openings: [opening(1, 0), opening(1, 1)] });
    const waiting = [1, 2, 3].map((id) =>
      wait(id, { length: exact(200), wanted: 1, weight: 1, people: [id], equipment: [] }),
    );
    waiting.push(wait(4, { length: exact(180), wanted: 0, weight: 5, people: [4], equipment: [] }));
    const dayOf4 = (plan: { places: { id: number; day: number }[] }) => plan.places.find(({ id }) => id === 4)?.day;
    expect(dayOf4(firstCome(single, waiting, 2))).toBe(1);
    const plan = planSurgeries(single, waiting, 2);
    expect(dayOf4(plan)).toBe(0);
    expect(plan.places).toHaveLength(4);

    for (const seed of [4, 5, 6]) {
      const many = Array.from({ length: 30 }, (_, id) => wait(id + 1));
      expect(planSurgeries(world(), many, 3, seed, 60_000).cost).toBeLessThanOrEqual(firstCome(world(), many, 3).cost);
    }
  });

  it('P14-05 the same requests give the same plan', () => {
    const waiting = Array.from({ length: 12 }, (_, id) => wait(id + 1));
    expect(planSurgeries(world(), waiting, 3, 7, 40_000)).toEqual(planSurgeries(world(), waiting, 3, 7, 40_000));
  });

  it('P14-06 learns that a procedure runs over, and trusts few examples less', () => {
    const past = (count: number, minutes: number) =>
      Array.from({ length: count }, () => ({ procedureId: 1, surgeonId: 1, booked: 60, minutes }));
    expect(new Durations([]).of(1, 1, 60).usual).toBeCloseTo(60);
    expect(new Durations(past(200, 90)).of(1, 1, 60).usual).toBeGreaterThan(88);
    const few = new Durations(past(2, 90)).of(1, 1, 60).usual;
    expect(few).toBeGreaterThan(62);
    expect(few).toBeLessThan(88);
    // A forgotten clock is not a surgery of nine hours.
    expect(
      new Durations([...past(50, 60), { procedureId: 1, surgeonId: 1, booked: 60, minutes: 560 }]).of(1, 1, 60).usual,
    ).toBeCloseTo(60);
  });
});

describe('phase 15: order, limits and money', () => {
  it('P15-02 the most urgent goes first, and a small complaint is not passed by for ever', () => {
    const now = Date.now();
    const came = (level: number | null, minutes: number) => ({ level, arrivedAt: new Date(now - minutes * 60_000) });
    expect(rank(came(1, 0), now)).toBeGreaterThan(rank(came(5, 1000), now));
    expect(rank(came(2, 1), now)).toBeGreaterThan(rank(came(5, 1000), now));
    expect(rank(came(4, 70), now)).toBeGreaterThan(rank(came(3, 10), now));
  });

  it('P15-05 marks a result as low, high or critical', () => {
    const limits = { low: 3.5, high: 5.1, criticalLow: 2.8, criticalHigh: 6.2 };
    expect([2.8, 3, 3.5, 5.1, 5.2, 6.2].map((value) => flagOf(value, limits))).toEqual([
      'CRITICAL',
      'LOW',
      'NORMAL',
      'NORMAL',
      'HIGH',
      'CRITICAL',
    ]);
  });

  it('P15-07 counts nights by midnights, across daylight saving, with one night at least', () => {
    const at = (text: string) => new Date(text);
    const zone = 'Africa/Cairo';
    const count = (...stays: [string, string][]) => [
      ...nightsOf(
        stays.map(([from, to], id) => ({ id, startsAt: at(from), endsAt: at(to) })),
        zone,
      ).values(),
    ];
    expect(count(['2026-01-01T08:00Z', '2026-01-01T14:00Z'])).toEqual([1]);
    expect(count(['2026-01-01T08:00Z', '2026-01-03T08:00Z'])).toEqual([2]);
    // Moved at noon: the first bed had the night, the second none.
    expect(count(['2026-01-01T08:00Z', '2026-01-02T10:00Z'], ['2026-01-02T10:00Z', '2026-01-02T15:00Z'])).toEqual([
      1, 0,
    ]);
    expect(count(['2026-04-23T20:00Z', '2026-04-24T20:00Z'])).toEqual([1]);
  });

  it('P15-08 the insurer pays its part, up to its limit', () => {
    const number = (value: number) => new Prisma.Decimal(value);
    expect(Number(shareOf(number(1000.01), { percent: number(80), billLimit: null }))).toBe(800.01);
    expect(Number(shareOf(number(1000), { percent: number(80), billLimit: number(500) }))).toBe(500);
    expect(Number(shareOf(number(1000), null))).toBe(0);
  });
});
