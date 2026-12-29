/**
 * Tries every method on invented clinics whose truth is known, beside simpler rules:
 * node --import tsx test/measure.ts > ../docs/MEASURED.md
 */
import { assignBeds, type FreeBed, type Need, whyNot } from '../src/beds/assign.js';
import { forecast } from '../src/beds/occupancy.js';
import { Lengths } from '../src/day/lengths.js';
import { MissedModel, type PastBooking } from '../src/day/missed.js';
import { randomFrom } from '../src/day/random.js';
import { gradeOf, replay } from '../src/day/replay.js';
import { notice, replan } from '../src/day/replan.js';
import type { Person } from '../src/day/simulate.js';
import { rank } from '../src/emergency/emergency.service.js';
import { Durations } from '../src/surgery/durations.js';
import { firstCome, type Opening, planSurgeries, type Waiting, type World as Theatres } from '../src/surgery/plan.js';
import { type Need as VaccineNeed, planCatchUp } from '../src/vaccines/catch-up.js';
import { driftOf } from '../src/warnings/growth-drift.js';
import { risesOf } from '../src/warnings/illness-rise.js';
import { stockNeed } from '../src/warnings/stock-need.js';
import { normal, opensAt, play, realDay, type RealVisit, usualWorld, type World } from './world.js';

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const show = (value: number, digits = 1) => value.toFixed(digits);
const percent = (share: number, digits = 0) => `${(share * 100).toFixed(digits)}%`;
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n');
const print = (...lines: string[]) => console.log(`${lines.join('\n\n')}\n`);

const worlds: [string, World][] = [
  ['Usual: visits of 17 and 9 minutes, booked as 15', usualWorld],
  ['Slow: visits of 24 and 14 minutes, booked as 15', { ...usualWorld, minutes: { ROUTINE: 24, FOLLOW_UP: 14 } }],
  ['Unsteady: lengths vary twice as much, 25% missed', { ...usualWorld, spread: 0.8, missed: 0.25 }],
  [
    'Exact: every visit takes the booked 15 minutes',
    { ...usualWorld, minutes: { ROUTINE: 15, FOLLOW_UP: 15 }, spread: 0.02, walkIns: 0 },
  ],
];

function turns() {
  const rows = worlds.map(([name, world], index) => {
    const random = randomFrom(100 + index);
    const days = Array.from({ length: 100 }, (_, day) => realDay(world, day, random));
    const past = days.slice(0, 40).flat();
    const usual = mean(past.flatMap(({ comes, length }) => (comes ? [length] : [])));
    const tried = replay(days.flat(), days[40][0].day);
    const grade = gradeOf(tried)!;
    // The best a person could do in their head, with the average and the time the last patient went in.
    const average = mean(
      tried.map(({ waiting, lasted, real }) => {
        const left = lasted === undefined ? 0 : Math.max(0, usual - lasted);
        return Math.abs(waiting * usual + left - real);
      }),
    );
    return [
      name,
      String(grade.visits),
      show(grade.error),
      show(grade.ruleError),
      show(average),
      percent(grade.inside),
      `${show(grade.width, 0)} min`,
    ];
  });
  print(
    '## Turn times',
    'For each arrival: the minutes between the predicted and the real call. Lower is better. The last rule is the best a person could do in their head. The range promises that eight of ten real times fall inside it.',
    table(
      [
        'Clinic',
        'Arrivals',
        'This engine',
        'Booked length × patients ahead',
        'Average length, less what the present visit has taken',
        'Inside the range',
        'Width of the range',
      ],
      rows,
    ),
  );
}

function missedVisits() {
  const kinds: [string, (patient: number, ahead: number) => number][] = [
    ['One family in four often misses', (patient) => (patient % 4 ? 0.05 : 0.35)],
    ['Visits booked long before are missed more', (_, ahead) => 0.04 + 0.012 * ahead],
    ['No pattern: every visit has the same chance', () => 0.12],
  ];
  const rows = kinds.map(([name, chance], kind) => {
    let [model, average, perfect, used, count] = [0, 0, 0, 0, 0];
    for (let clinic = 0; clinic < 20; clinic++) {
      const random = randomFrom(1000 * kind + clinic);
      const all = Array.from({ length: 1500 }, (_, index) => {
        const patientId = 1 + Math.floor(random() * 200);
        const ahead = Math.floor(random() * 21);
        const startsAt = new Date(Date.UTC(2026, 0, 1) + index * 7_200_000);
        const truth = chance(patientId, ahead);
        const visit: PastBooking = {
          patientId,
          type: 'ROUTINE',
          startsAt,
          bookedAt: new Date(startsAt.getTime() - ahead * 86_400_000),
          byParent: false,
          minute: 600 + Math.floor(random() * 360),
          missed: random() < truth,
        };
        return { ...visit, truth };
      });
      const past = all.slice(0, 1000);
      const share = past.filter(({ missed }) => missed).length / past.length;
      const learned = new MissedModel(past);
      used += Number(learned.learned);
      for (const visit of all.slice(1000)) {
        const real = Number(visit.missed);
        model += (learned.chance(visit) - real) ** 2;
        average += (share - real) ** 2;
        perfect += (visit.truth - real) ** 2;
        count++;
      }
    }
    const gain = (average - model) / (average - perfect);
    return [
      name,
      show(model / count, 4),
      show(average / count, 4),
      show(perfect / count, 4),
      average - perfect < 0.0005 * count ? 'nothing to find' : percent(gain),
      `${used} of 20`,
    ];
  });
  print(
    '## Missed visits',
    '20 clinics of each kind learn from 1,000 visits and are tried on the next 500. The number is the mean squared error of the chance. Nobody can do better than the last error column, which knows the truth.',
    table(
      [
        'Clinic',
        'This engine',
        'Plain average',
        'Knowing the truth',
        'Share of the possible gain',
        'Learned pattern was used',
      ],
      rows,
    ),
  );
}

interface Rest {
  waiting: number;
  over: number;
  calls: number;
}
/** A doctor starts late. At some moment the plan may change once, and then the real day goes on. */
function lateDay(world: World, random: () => number, lengths: Lengths, arrivals: number[], late: number) {
  const visits = realDay(world, 0, random);
  const start = opensAt + late;
  play(visits, start);
  const now = opensAt + 90;
  const closes = opensAt + world.visits * world.slot + 60;
  const seen = visits.filter(({ arrived, done, isWalkIn }) =>
    isWalkIn ? arrived !== undefined && arrived <= now && done! > now : done === undefined || done > now,
  );
  const people = seen.map(({ id, type, called, arrived, booked }): Person => {
    if (called !== undefined && called <= now) return { id, type, state: 'with', at: called - now, miss: 0 };
    if (arrived !== undefined && arrived <= now) return { id, type, state: 'waiting', at: arrived - now, miss: 0 };
    return { id, type, state: 'coming', at: booked - now, miss: world.missed };
  });
  const restOf = (moves: { id: number; by: number }[]): Rest => {
    const by = new Map(moves.map((move) => [move.id, move.by]));
    const after = visits.map((visit): RealVisit => ({ ...visit, booked: visit.booked + (by.get(visit.id) ?? 0) }));
    play(after, start);
    const rest = after.filter(({ comes, called }) => comes && called! > now);
    return {
      waiting: rest.reduce((sum, { called, arrived }) => sum + called! - Math.max(now, arrived!), 0),
      over: Math.max(0, Math.max(...after.map(({ done }) => done ?? 0)) - closes),
      calls: moves.length,
    };
  };
  const inside = seen.find(({ called }) => called !== undefined && called <= now);
  const behind = inside ? Math.max(0, Math.round((inside.called! - inside.booked) / 5) * 5) : 0;
  const home = people.filter(({ state, at }) => state === 'coming' && at >= notice);
  const day = { doctorId: 1, people, opens: opensAt - now, closes: closes - now, slotMinutes: world.slot };
  return {
    none: restOf([]),
    all: restOf(behind >= 10 ? home.map(({ id }) => ({ id, by: behind })) : []),
    engine: restOf(replan(day, lengths, arrivals).moves),
  };
}

function plans() {
  const rows = [
    ['Usual clinic, on time', usualWorld, 0],
    ['Usual clinic, starts 30 minutes late', usualWorld, 30],
    ['Usual clinic, starts 60 minutes late', usualWorld, 60],
    ['Slow clinic, on time', worlds[1][1], 0],
    ['Slow clinic, starts 30 minutes late', worlds[1][1], 30],
  ].flatMap(([name, world, late], index) => {
    const random = randomFrom(300 + index);
    const past = Array.from({ length: 40 }, (_, day) => realDay(world as World, day, random)).flat();
    const came = past.filter(({ comes }) => comes);
    const lengths = new Lengths(came.map(({ type, length }) => ({ doctorId: 1, type, minutes: length })));
    const arrivals = came.filter(({ isWalkIn }) => !isWalkIn).map(({ by }) => by);
    const days = Array.from({ length: 150 }, () => lateDay(world as World, random, lengths, arrivals, late as number));
    const line = (way: 'none' | 'all' | 'engine') => (key: keyof Rest) => mean(days.map((day) => day[way][key]));
    const [none, all, engine] = [line('none'), line('all'), line('engine')];
    return [
      [
        name as string,
        show(none('waiting'), 0),
        show(all('waiting'), 0),
        show(engine('waiting'), 0),
        [none, all, engine].map((one) => show(one('over'), 0)).join(' / '),
        `${show(all('calls'))} / ${show(engine('calls'))}`,
        percent(mean(days.map((day) => Number(day.engine.waiting > day.none.waiting + 1)))),
      ],
    ];
  });
  print(
    '## A new plan when the doctor is late',
    '150 real days of each kind. After 90 minutes the plan may change once. Then the day goes on with the visits as they really were, which no plan could know. Waiting is in minutes, for all families together.',
    table(
      [
        'Day',
        'Waiting, no change',
        'Waiting, everyone moved by the delay',
        'Waiting, this engine',
        'Minutes past closing (none / everyone / engine)',
        'Calls to families (everyone / engine)',
        'Days made worse by the engine',
      ],
      rows,
    ),
  );
}

function vaccines() {
  // An invented card: vaccine, live or not, due ages in days, least gap.
  const card: [boolean, number[], number][] = [
    [true, [0], 28],
    [false, [0, 60, 180], 28],
    [false, [60, 120, 180, 540], 28],
    [false, [60, 120, 365], 28],
    [true, [365, 540], 28],
    [true, [365, 1500], 84],
    [false, [365, 545], 180],
  ];
  const rows = [
    ['On time, one dose forgotten', 0.05, 900],
    ['Several doses missing', 0.35, 900],
    ['Almost nothing given', 0.9, 700],
  ].map(([name, missed, oldest], kind) => {
    const random = randomFrom(500 + kind);
    const results = Array.from({ length: 200 }, () => {
      const age = 200 + Math.floor(random() * (oldest as number));
      const lives: number[] = [];
      const needs = card.flatMap(([isLive, dues, gap], vaccineId): VaccineNeed[] => {
        const lost = dues.findIndex((due) => due > age - 5 || random() < (missed as number));
        if (lost < 0) return [];
        const last = lost ? dues[lost - 1] - age + 2 : undefined;
        if (isLive && last !== undefined) lives.push(last);
        const doses = dues.slice(lost).map((due, index) => ({ doseNumber: lost + index + 1, due: due - age, gap }));
        return [{ vaccineId, isLive, last, doses }];
      });
      const started = performance.now();
      const plan = planCatchUp({
        today: 0,
        needs,
        lastLive: lives.length ? Math.max(...lives) : undefined,
        isOpen: (day) => ![5, 6].includes(day % 7),
      });
      return { ...plan, took: performance.now() - started, doses: needs.flatMap(({ doses }) => doses).length };
    }).filter(({ doses }) => doses);
    const each = (value: (one: (typeof results)[number]) => number) => mean(results.map(value));
    return [
      name as string,
      show(each(({ doses }) => doses)),
      show(each(({ plain }) => plain.visits)),
      show(each(({ visits }) => visits.length)),
      show(each(({ late, plain, doses }) => (late - plain.late) / doses)),
      percent(each(({ isProven }) => Number(isProven))),
      `${show(Math.max(...results.map(({ took }) => took)), 0)} ms`,
    ];
  });
  print(
    '## Vaccine catch-up',
    '200 invented patients of each kind, with an invented card of 7 vaccines, 3 of them live. The plain plan gives every dose on the first day it is allowed. A visit saved is worth 21 days of waiting, shared by its doses.',
    table(
      [
        'Patient',
        'Doses left',
        'Visits, plain plan',
        'Visits, this planner',
        'Extra days for each dose',
        'Proven to be the best',
        'Slowest',
      ],
      rows,
    ),
  );
}

function growth() {
  const random = randomFrom(700);
  const patient = (slope: number, wrong: boolean) => {
    const odd = wrong ? Math.floor(random() * 6) : -1;
    return Array.from({ length: 6 }, (_, index) => ({
      ageDays: 300 + index * 55,
      z: 0.2 + slope * index + 0.15 * normal(random) + (index === odd ? 2 * (random() < 0.5 ? -1 : 1) : 0),
    }));
  };
  const rows = [
    ['Steady', 0, false],
    ['Steady, with one wrong number', 0, true],
    ['Falls half a curve in 9 months', -0.067, false],
    ['Falls one and a half curves', -0.2, false],
    ['Falls two curves', -0.27, false],
    ['Falls two curves, with one wrong number', -0.27, true],
  ].map(([name, slope, wrong]) => {
    const patients = Array.from({ length: 2000 }, () => patient(slope as number, wrong as boolean));
    const simple = (points: { z: number }[]) => Math.abs(points.at(-1)!.z - points[0].z) >= 0.67;
    return [
      name as string,
      percent(mean(patients.map((points) => Number(driftOf(points) !== undefined))), 1),
      percent(mean(patients.map((points) => Number(simple(points)))), 1),
    ];
  });
  print(
    '## Growth',
    'How often a patient gets a warning, among 2,000 invented patients with 6 measurements each. The simple rule compares only the first and the last measurement.',
    table(['Patient', 'This engine', 'First against last'], rows),
  );
}

function illness() {
  const random = randomFrom(800);
  const poisson = (expected: number) => {
    let count = 0;
    for (let left = random(); left > Math.exp(-expected); left *= random()) count++;
    return count;
  };
  const usual = [0.5, 1, 2, 3, 4, 5, 6, 8];
  const rows = [1, 2, 3, 4].map((times) => {
    let [found, simple] = [0, 0];
    const weeks = 2000;
    for (let week = 0; week < weeks; week++) {
      const counts = usual.map((each, index) => ({
        label: String(index),
        recent: poisson(index === 4 ? each * times : each),
        before: poisson(each * 8),
      }));
      const visits = 40 + 4 * (times - 1);
      const rises = risesOf(counts, visits, 320).map(({ label }) => label);
      const doubled = counts
        .filter(({ recent, before }) => recent >= 2 && recent >= before / 4)
        .map(({ label }) => label);
      found += Number(times === 1 ? rises.length > 0 : rises.includes('4'));
      simple += Number(times === 1 ? doubled.length > 0 : doubled.includes('4'));
    }
    const name = times === 1 ? 'Nothing changed (a warning is false)' : `One illness is ${times} times as common`;
    return [name, percent(found / weeks, 1), percent(simple / weeks, 1)];
  });
  print(
    '## Illness',
    'How often a week gets a warning, over 2,000 weeks with 8 illnesses. The simple rule warns when an illness is seen twice as often as usual.',
    table(['Week', 'This engine', 'Twice the usual'], rows),
  );
}

function stock() {
  const random = randomFrom(900);
  const comes = 0.8;
  let [short, shortSimple, order, orderSimple] = [0, 0, 0, 0];
  const clinics = 400;
  for (let clinic = 0; clinic < clinics; clinic++) {
    const due = Array.from({ length: 5 + Math.floor(random() * 30) }, () => ({ day: Math.floor(random() * 60) - 10 }));
    const left = Math.floor(random() * 15);
    const need = stockNeed(due, [{ id: 1, batchNumber: 'A', lasts: 300, left }], comes, 60, clinic + 1);
    const average = Math.max(0, Math.round(due.length * comes) - left);
    const real = due.filter(
      ({ day }) => random() < comes && Math.max(0, day) + Math.floor(-Math.log(1 - random()) * 9) <= 60,
    ).length;
    short += Number(real > left + need.order);
    shortSimple += Number(real > left + average);
    order += need.order;
    orderSimple += average;
  }
  print(
    '## Vaccine stock',
    `${clinics} invented fridges and the 60 days after the order. The simple rule orders for the average.`,
    table(
      ['Order', 'Ran short', 'Doses ordered'],
      [
        ['This engine, made to run short 5 times in 100', percent(short / clinics, 1), show(order / clinics)],
        ['For the average', percent(shortSimple / clinics, 1), show(orderSimple / clinics)],
      ],
    ),
  );
}

function bedsForAll() {
  const random = randomFrom(1300);
  const total = { engine: [0, 0, 0], plain: [0, 0, 0], asked: 0, urgent: 0, slowest: 0 };
  for (let round = 0; round < 150; round++) {
    const rooms = Array.from({ length: 24 }, (_, id) => ({
      id,
      departmentId: 1 + (id % 3),
      kind: id % 8 === 7 ? ('PRIVATE' as const) : ('WARD' as const),
      guests: id % 4 === 0 ? ('MALE' as const) : id % 4 === 1 ? ('FEMALE' as const) : ('ANY' as const),
      present: random() < 0.5 ? [random() < 0.5 ? ('MALE' as const) : ('FEMALE' as const)] : [],
    }));
    const free = rooms.flatMap(({ id, guests, present, ...room }) => {
      const inside = guests === 'ANY' || !present.length ? present : [guests];
      const count = room.kind === 'PRIVATE' ? Number(!inside.length) : Math.floor(random() * 3);
      return Array.from({ length: count }, (_, bed): FreeBed => ({
        ...room,
        id: id * 10 + bed,
        roomId: id,
        guests,
        present: inside,
      }));
    });
    const needs = Array.from({ length: free.length }, (_, id): Need => ({
      id,
      departmentId: 1 + Math.floor(random() * 3),
      roomKind: random() < 0.1 ? 'PRIVATE' : 'WARD',
      sex: random() < 0.5 ? 'MALE' : 'FEMALE',
      ageYears: 20 + random() * 60,
      priority: 1 + Math.floor(random() * 5),
      late: random() * 10,
    }));
    const started = performance.now();
    const best = assignBeds(needs, free).placed;
    total.slowest = Math.max(total.slowest, performance.now() - started);
    // By hand: the most urgent first, each into a fitting bed of the own ward, or else of another one.
    const open = free.map((bed) => ({ ...bed, present: [...bed.present] }));
    const plain = needs
      .toSorted((one, two) => one.priority - two.priority || two.late - one.late)
      .flatMap((need) => {
        const fits = open.filter((bed) => !whyNot(need, bed));
        const bed = fits.find(({ departmentId }) => departmentId === need.departmentId) ?? fits[0];
        if (!bed) return [];
        open.splice(open.indexOf(bed), 1);
        for (const other of open) if (other.roomId === bed.roomId) other.present.push(need.sex);
        return [{ needId: need.id, otherWard: bed.departmentId !== need.departmentId }];
      });
    total.asked += needs.length;
    total.urgent += needs.filter(({ priority }) => priority < 3).length;
    for (const [way, placed] of [
      ['engine', best],
      ['plain', plain],
    ] as const) {
      total[way][0] += placed.length;
      total[way][1] += placed.filter(({ needId }) => needs[needId].priority < 3).length;
      total[way][2] += placed.filter(({ otherWard }) => !otherWard).length;
    }
  }
  const line = (name: string, [placed, urgent, own]: number[]) => [
    name,
    percent(placed / total.asked, 1),
    percent(urgent / total.urgent, 1),
    percent(own / total.asked, 1),
  ];
  print(
    '## Beds for everyone who waits',
    `150 mornings with as many patients as free beds. Rooms for men, for women and for whoever comes first are mixed, so not everyone can fit. By hand means the most urgent first, each into the first bed that fits. The slowest answer took ${show(total.slowest, 0)} ms.`,
    table(
      ['Way', 'Got a bed', 'Urgent patients who got a bed', 'Got a bed in their own ward'],
      [line('This engine', total.engine), line('By hand', total.plain)],
    ),
  );
}

function wards() {
  const kinds: [string, number, number, number, (random: () => number) => number][] = [
    ['Medical ward, about 4 days', 24, 20, 5, (random) => 3.4 * Math.exp(0.6 * normal(random))],
    ['Short stays, about 2 days', 16, 6, 6, (random) => 1.7 * Math.exp(0.6 * normal(random))],
    ['A few very long stays', 24, 18, 3, (random) => (random() < 0.15 ? 20 : 3) * Math.exp(0.4 * normal(random))],
  ];
  const rows = kinds.map(([name, beds, start, perDay, length], index) => {
    const random = randomFrom(1400 + index);
    const poisson = (expected: number) => {
      let count = 0;
      for (let left = random(); left > Math.exp(-expected); left *= random()) count++;
      return count;
    };
    const pastDays = Array.from({ length: 300 }, () => length(random));
    let [within, days, error, same] = [0, 0, 0, 0];
    for (let round = 0; round < 400; round++) {
      // Everyone inside has been there for a while, and is still there.
      const people = Array.from({ length: start }, () => {
        for (;;) {
          const [whole, been] = [length(random), random() * 6];
          if (whole > been) return { been, left: whole - been };
        }
      });
      const coming = Array.from({ length: 7 }, (_, day) =>
        Array.from({ length: poisson(perDay) }, () => day + random()).map((from) => ({
          from,
          to: from + length(random),
        })),
      ).flat();
      const inside = people.map(({ been }) => been);
      for (const { ahead, expected, low, high } of forecast({ beds, inside, planned: [], perDay, pastDays }, 7)) {
        const real =
          people.filter(({ left }) => left > ahead).length +
          coming.filter(({ from, to }) => from <= ahead && to > ahead).length;
        days++;
        within += Number(real >= low && real <= high);
        error += Math.abs(real - expected);
        same += Math.abs(real - start);
      }
    }
    return [name, show(error / days), show(same / days), percent(within / days)];
  });
  print(
    '## How full a ward will be',
    '400 weeks of each kind, forecast one to seven days ahead. The error is counted in beds. The range promises eight of ten days.',
    table(['Ward', 'Error of this engine', 'Error of “as many as today”', 'Inside the range'], rows),
  );
}

function surgeries() {
  const rows = [
    ['Room to spare: 30 requests', 30],
    ['Busy: 45 requests', 45],
    ['More than fits: 60 requests', 60],
  ].map(([name, count], kind) => {
    const random = randomFrom(1500 + kind);
    const sum = { engine: 0, due: 0, first: 0, slowest: 0, left: [0, 0, 0] };
    const rounds = 12;
    for (let round = 0; round < rounds; round++) {
      const openings: Opening[] = Array.from({ length: 20 }, (_, index) => {
        const day = Math.floor(index / 4);
        return {
          theatreId: 1 + (index % 4),
          day,
          departmentId: 1,
          open: day * 1440 + 480,
          close: day * 1440 + 960,
          turnover: 20,
        };
      });
      const theatres: Theatres = {
        openings,
        theatreBusy: new Map(),
        personBusy: new Map(),
        patientBusy: new Map(),
        equipmentBusy: new Map(),
        equipmentCount: new Map([[1, 1]]),
      };
      const waiting = Array.from({ length: count as number }, (_, id): Waiting => {
        const isUrgent = random() < 0.2;
        return {
          id,
          patientId: id,
          people: [Math.floor(random() * 6)],
          equipment: random() < 0.25 ? [1] : [],
          length: { usual: 40 + random() * 140, spread: 0.2 },
          wanted: Math.floor(random() * (isUrgent ? 2 : 5)),
          weight: isUrgent ? 5 : 1,
          asked: id,
        };
      });
      // A surgery without a place is counted as done on the day after the plan.
      const late = ({ places }: { places: { id: number; day: number }[] }) => {
        const days = new Map(places.map(({ id, day }) => [id, day]));
        return waiting.reduce((all, { id, wanted, weight }) => {
          return all + weight * Math.max(0, (days.get(id) ?? 5) - wanted);
        }, 0);
      };
      const started = performance.now();
      const engine = planSurgeries(theatres, waiting, 5, round + 1);
      sum.slowest = Math.max(sum.slowest, performance.now() - started);
      const byDate = waiting.toSorted((one, two) => one.wanted - two.wanted || two.weight - one.weight);
      const due = firstCome(
        theatres,
        byDate.map((one, asked) => ({ ...one, asked })),
        5,
      );
      const first = firstCome(theatres, waiting, 5);
      sum.engine += late(engine);
      sum.due += late(due);
      sum.first += late(first);
      for (const [index, { left }] of [engine, due, first].entries()) sum.left[index] += left.length;
    }
    return [
      name as string,
      show(sum.engine / rounds),
      show(sum.due / rounds),
      show(sum.first / rounds),
      sum.left.map((left) => show(left / rounds)).join(' / '),
      `${show(sum.slowest / 1000)} s`,
    ];
  });
  print(
    '## The plan of the theatres',
    'Four theatres over five days, six surgeons, and one machine that a quarter of the surgeries need. The number is the days late in all, where a day counts five times for an urgent patient. 12 lists of each kind.',
    table(
      [
        'List',
        'This planner',
        'By the wanted day',
        'In the order asked',
        'Without a place (planner / by day / in order)',
        'Slowest',
      ],
      rows,
    ),
  );

  const random = randomFrom(1600);
  const truth = (procedure: number, surgeon: number) => 60 * (0.8 + 0.12 * procedure) * (0.9 + 0.06 * surgeon);
  const one = () => {
    const [procedureId, surgeonId] = [Math.floor(random() * 6), Math.floor(random() * 5)];
    const minutes = truth(procedureId, surgeonId) * Math.exp(0.18 * normal(random));
    return { procedureId, surgeonId, booked: 60, minutes };
  };
  const learned = [20, 100, 600].map((count) => {
    const lengths = new Durations(Array.from({ length: count }, one));
    const next = Array.from({ length: 2000 }, one);
    const guess = ({ procedureId, surgeonId, booked }: (typeof next)[number]) =>
      lengths.of(procedureId, surgeonId, booked).usual;
    return [
      String(count),
      `${show(mean(next.map((row) => Math.abs(guess(row) - row.minutes))))} min`,
      `${show(mean(next.map((row) => Math.abs(row.booked - row.minutes))))} min`,
      `${show(mean(next.map((row) => Math.abs(truth(row.procedureId, row.surgeonId) - row.minutes))))} min`,
    ];
  });
  print(
    '## How long a surgery takes',
    'Six procedures and five surgeons, each with a pace of their own, all booked as 60 minutes. The error for the next 2,000 surgeries.',
    table(['Past surgeries', 'This engine', 'As booked', 'Knowing the truth'], learned),
  );
}

function emergency() {
  const limits = [0, 0, 10, 30, 60, 120];
  const ways: [string, (one: { level: number; arrivedAt: Date }, now: number) => number][] = [
    ['This engine', rank],
    ['The most urgent level first, always', ({ level, arrivedAt }) => -level * 1e15 - arrivedAt.getTime()],
    ['In the order they came', ({ arrivedAt }) => -arrivedAt.getTime()],
  ];
  const rows = ways.map(([name, order]) => {
    const random = randomFrom(1700);
    const waits: { level: number; wait: number }[] = [];
    for (let day = 0; day < 200; day++) {
      const people: { level: number; arrivedAt: Date }[] = [];
      for (let at = 0; at < 960; at += -Math.log(1 - random()) * 7.4) {
        const dice = random();
        const level = dice < 0.02 ? 1 : dice < 0.12 ? 2 : dice < 0.45 ? 3 : dice < 0.8 ? 4 : 5;
        people.push({ level, arrivedAt: new Date(at * 60_000) });
      }
      const free = [0, 0];
      const line: typeof people = [];
      while (people.length || line.length) {
        const doctor = free[0] <= free[1] ? 0 : 1;
        if (!line.length) free[doctor] = Math.max(free[doctor], people[0].arrivedAt.getTime() / 60_000);
        while (people.length && people[0].arrivedAt.getTime() / 60_000 <= free[doctor]) line.push(people.shift()!);
        const now = free[doctor] * 60_000;
        const next = line.reduce((best, one) => (order(one, now) > order(best, now) ? one : best));
        line.splice(line.indexOf(next), 1);
        waits.push({ level: next.level, wait: (now - next.arrivedAt.getTime()) / 60_000 });
        free[doctor] += 14 * Math.exp(0.5 * normal(random) - 0.125);
      }
    }
    const of = (levels: number[]) => waits.filter(({ level }) => levels.includes(level));
    const inTime = (levels: number[]) => {
      const some = of(levels);
      return percent(some.filter(({ level, wait }) => wait <= limits[level]).length / some.length);
    };
    const last = of([5])
      .map(({ wait }) => wait)
      .toSorted((one, two) => one - two);
    return [name, inTime([2]), inTime([3]), inTime([4, 5]), `${show(last[Math.floor(last.length * 0.95)], 0)} min`];
  });
  print(
    '## The order in the emergency department',
    '200 days of 16 hours with two doctors who are almost always busy. How many were seen within the limit of their level (10, 30, 60 and 120 minutes), and how long the last of the least urgent waited.',
    table(['Order', 'Level 2 in time', 'Level 3 in time', 'Levels 4 and 5 in time', 'Level 5: 95% within'], rows),
  );
}

print(
  '# What the methods achieve',
  'Written by `api/test/measure.ts`. Do not edit. Run it again with the command in [ENGINE.md](ENGINE.md).',
  "**Every clinic, patient and visit here is invented.** The numbers show that the methods work when a clinic behaves as assumed. They do not show how accurate they would be in a real clinic. The dashboard measures that from the clinic's own visits.",
);
for (const part of [
  turns,
  missedVisits,
  plans,
  vaccines,
  growth,
  illness,
  stock,
  bedsForAll,
  wards,
  surgeries,
  emergency,
]) {
  const started = performance.now();
  part();
  console.error(part.name, Math.round(performance.now() - started), 'ms');
}
