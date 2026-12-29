import { Lengths } from '../src/day/lengths.js';
import { MissedModel, type PastBooking } from '../src/day/missed.js';
import { randomFrom } from '../src/day/random.js';
import { gradeOf, replay } from '../src/day/replay.js';
import { type DayToPlan, fits, replan } from '../src/day/replan.js';
import { columnOf, drawDays, type Person, playDays, rangeOf } from '../src/day/simulate.js';
import { normal, opensAt, realDay, usualWorld } from './world.js';

const person = (over: Partial<Person>): Person => ({
  id: 1,
  type: 'ROUTINE',
  state: 'coming',
  at: 0,
  miss: 0,
  ...over,
});
const always = (minutes: number) =>
  new Lengths(Array.from({ length: 5000 }, () => ({ doctorId: 1, type: 'ROUTINE' as const, minutes })));
const onTime = Array<number>(30).fill(0);

describe('the day engine', () => {
  it('P10-01 a queue with fixed lengths gives the exact times', () => {
    const people = [
      person({ id: 1, state: 'with', at: -4 }),
      person({ id: 2, state: 'waiting', at: 2 }),
      person({ id: 3, state: 'waiting', at: 1 }),
      person({ id: 4, at: 5 }),
      person({ id: 5, at: 60 }),
    ];
    const draws = drawDays(people, 1, always(10), onTime, 50, randomFrom(1));
    const days = playDays(people, draws, 0);
    const middle = (index: number) => rangeOf(columnOf(days.start, index, people.length))!.likely;
    // The lower number goes first. The last patient finds the doctor free.
    expect([middle(2), middle(1), middle(3), middle(4)]).toEqual([6, 16, 26, 60]);
    expect(rangeOf(days.finish)!.likely).toBe(70);
    expect(rangeOf(days.idle)!.likely).toBe(24);
  });

  it('P10-01 the doctor does not start before the opening time', () => {
    const people = [person({ state: 'waiting' })];
    const draws = drawDays(people, 1, always(10), onTime, 10, randomFrom(1));
    expect(rangeOf(playDays(people, draws, 25).start)!.likely).toBe(25);
  });

  it('P10-01 a visit that has lasted long is expected to last a little more, never less than nothing', () => {
    const lengths = new Lengths([5, 10, 15, 20, 40].map((minutes) => ({ doctorId: 1, type: 'ROUTINE', minutes })));
    const random = randomFrom(3);
    for (const lasted of [0, 12, 39, 300]) {
      const left = Array.from({ length: 200 }, () => lengths.left(1, 'ROUTINE', lasted, random));
      expect(Math.min(...left)).toBeGreaterThan(0);
      expect(Math.max(...left)).toBeLessThanOrEqual(45);
    }
  });

  it('P10-02 beats the simple rule on a clinic it has watched, and its ranges keep their promise', () => {
    const random = randomFrom(11);
    const visits = Array.from({ length: 70 }, (_, index) => realDay(usualWorld, index, random)).flat();
    const from = visits.find(({ id }) => id === 4000)!.day;
    const grade = gradeOf(replay(visits, from))!;
    expect(grade.visits).toBeGreaterThan(400);
    expect(grade.error).toBeLessThan(grade.ruleError * 0.85);
    // The range promises eight of ten.
    expect(grade.inside).toBeGreaterThan(0.75);
    expect(grade.inside).toBeLessThan(0.95);
  });

  it('P10-02 the simple rule it is compared with is a fair one', () => {
    const exact = { ...usualWorld, minutes: { ROUTINE: 15, FOLLOW_UP: 15 }, spread: 0, walkIns: 0 };
    const random = randomFrom(2);
    const visits = Array.from({ length: 12 }, (_, index) => realDay(exact, index, random)).flat();
    // Whoever comes before the clinic opens waits for the door too, which neither way knows.
    const early = new Set(visits.filter(({ arrived }) => arrived! % 1440 < opensAt).map(({ id }) => id));
    const all = replay(visits, visits.find(({ id }) => id === 1000)!.day);
    const tried = all.filter(({ id }) => !early.has(id));
    expect(tried.length).toBeGreaterThan(20);
    // With equal visits, the patients ahead and the clock say exactly when the doctor calls.
    for (const { waiting, lasted, real, rule } of tried) {
      expect(waiting * 15 + (lasted === undefined ? 0 : 15 - lasted)).toBeCloseTo(real, 6);
      expect(rule).toBe((waiting + Number(lasted !== undefined)) * 15);
    }
  });

  it('P10-03 a booked patient counts less the longer nobody comes', () => {
    const arrivals = [-10, -5, -5, 0, 0, 0, 5, 5, 10, 20, -10, -5, -5, 0, 0, 0, 5, 5, 10, 20];
    const comes = (at: number) => {
      const draws = drawDays([person({ at, miss: 0.2 })], 1, always(10), arrivals, 4000, randomFrom(5));
      return draws.arrival.filter((by) => !Number.isNaN(by)).length / 4000;
    };
    expect(comes(30)).toBeCloseTo(0.8, 1);
    // One family in ten comes more than twelve minutes late.
    expect(comes(-12)).toBeCloseTo((0.8 * 0.1) / (0.8 * 0.1 + 0.2), 1);
    expect(comes(-60)).toBe(0);
  });

  const bookings = (chance: (patientId: number, ahead: number) => number, count = 1500): PastBooking[] => {
    const random = randomFrom(21);
    return Array.from({ length: count }, (_, index) => {
      const patientId = 1 + Math.floor(random() * 120);
      const ahead = Math.floor(random() * 20);
      const startsAt = new Date(Date.UTC(2026, 0, 1) + index * 3_600_000);
      return {
        patientId,
        type: 'ROUTINE',
        startsAt,
        bookedAt: new Date(startsAt.getTime() - ahead * 86_400_000),
        byParent: false,
        minute: 600 + Math.floor(random() * 360),
        missed: random() < chance(patientId, ahead),
      };
    });
  };
  const next = (patientId: number, ahead: number) => ({
    patientId,
    type: 'ROUTINE' as const,
    startsAt: new Date(Date.UTC(2026, 5, 1)),
    bookedAt: new Date(Date.UTC(2026, 5, 1) - ahead * 86_400_000),
    byParent: false,
    minute: 700,
  });

  it('P10-04 finds who misses visits, and that early bookings are forgotten more', () => {
    const model = new MissedModel(
      bookings((patientId, ahead) => (patientId % 4 ? 0.04 : 0.35) + (ahead > 10 ? 0.12 : 0)),
    );
    expect(model.learned).toBe(true);
    expect(model.trial!.error).toBeLessThan(model.trial!.averageError);
    expect(model.chance(next(8, 0))).toBeGreaterThan(2 * model.chance(next(7, 0)));
    expect(model.chance(next(7, 19))).toBeGreaterThan(model.chance(next(7, 0)));
  });

  it('P10-04 uses the average when there is no pattern to find, or too little past', () => {
    const none = new MissedModel(bookings(() => 0.1, 400));
    expect(Math.abs(none.chance(next(7, 3)) - 0.1)).toBeLessThan(0.08);
    const few = new MissedModel(bookings(() => 0.1, 30));
    expect(few.learned).toBe(false);
    expect(few.trial).toBeUndefined();
    expect(new MissedModel([]).chance(next(1, 1))).toBeCloseTo(1 / 12);
  });

  /** A doctor who is far behind: a long visit now, four waiting and a full list to come. */
  const behind = (): DayToPlan => ({
    doctorId: 1,
    opens: -120,
    closes: 300,
    slotMinutes: 15,
    people: [
      person({ id: 1, state: 'with', at: -10 }),
      ...[2, 3, 4, 5].map((id) => person({ id, state: 'waiting', at: id })),
      ...Array.from({ length: 10 }, (_, index) => person({ id: 10 + index, at: 15 + index * 15, miss: 0.05 })),
    ],
  });

  it('P10-05 a better plan keeps every rule, and helps on days it was not chosen on', () => {
    const day = behind();
    const random = randomFrom(9);
    const lengths = new Lengths(
      Array.from({ length: 300 }, () => ({
        doctorId: 1,
        type: 'ROUTINE',
        minutes: 16 * Math.exp(0.35 * normal(random)),
      })),
    );
    const { before, after, moves } = replan(day, lengths, onTime);
    expect(after).toBeDefined();
    expect(after!.waiting).toBeLessThan(before.waiting * 0.8);
    const times = new Map(day.people.map(({ id, at }) => [id, at]));
    for (const { id, by } of moves) {
      expect(times.get(id)).toBeGreaterThanOrEqual(45);
      expect(by).toBeGreaterThan(0);
      expect(by).toBeLessThanOrEqual(90);
      expect(by % 5).toBe(0);
      times.set(id, times.get(id)! + by);
      expect(times.get(id)! + day.slotMinutes).toBeLessThanOrEqual(day.closes);
    }
    const coming = day.people.filter(({ state }) => state === 'coming').map(({ id }) => times.get(id)!);
    const sorted = coming.toSorted((one, two) => one - two);
    expect(sorted.every((at, index) => !index || at - sorted[index - 1] >= day.slotMinutes)).toBe(true);
  });

  it('P10-05 a day on time is left alone', () => {
    const people = Array.from({ length: 6 }, (_, index) => person({ id: index, at: 60 + index * 30 }));
    const day = { doctorId: 1, opens: 0, closes: 400, slotMinutes: 15, people };
    expect(replan(day, always(10), onTime)).toMatchObject({ after: undefined, moves: [] });
  });

  it('P10-07 the best time for one more patient is where nobody else waits longer', () => {
    const people = [60, 75, 90, 180].map((at, id) => person({ id, at }));
    const day = { doctorId: 1, opens: 0, closes: 240, slotMinutes: 15, people };
    const found = fits(day, [60, 75, 120, 225], always(14), onTime);
    expect(found[0].at).toBe(120);
    expect(found[0].addedWait).toBeLessThan(1);
    expect(found.find(({ at }) => at === 60)!.addedWait).toBeGreaterThan(20);
  });

  it('P12-10 an hour booked for a root canal is planned as an hour', () => {
    // Short checks taught the clinic that visits run a fifth over. The long visit follows the same share.
    const lengths = new Lengths(
      Array.from({ length: 5000 }, () => ({ doctorId: 1, type: 'ROUTINE' as const, minutes: 18, booked: 15 })),
    );
    const random = randomFrom(4);
    const mean = (booked?: number) =>
      Array.from({ length: 4000 }, () => lengths.draw(1, 'ROUTINE', random, booked)).reduce(
        (sum, one) => sum + one,
        0,
      ) / 4000;
    expect(mean()).toBeCloseTo(18, 0);
    expect(mean(60)).toBeCloseTo(72, 0);

    // Nobody is moved into the hour before them.
    const long = [90, 150, 210].map((at, index) => person({ id: 10 + index, at, booked: 60 }));
    const people = [
      person({ id: 1, state: 'with', at: -5, booked: 60 }),
      person({ id: 2, at: 30, booked: 60 }),
      ...long,
    ];
    const day = { doctorId: 1, opens: -60, closes: 480, slotMinutes: 15, people };
    const { moves } = replan(day, lengths, onTime);
    const times = new Map(people.map(({ id, at }) => [id, at]));
    for (const { id, by } of moves) times.set(id, times.get(id)! + by);
    const moved = new Set(moves.map(({ id }) => id));
    const inOrder = [2, 10, 11, 12].map((id) => ({ id, at: times.get(id)! }));
    for (const [index, { id, at }] of inOrder.entries())
      if (index && moved.has(id)) expect(at).toBeGreaterThanOrEqual(inOrder[index - 1].at + 60);
  });
});
