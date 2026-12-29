import { randomFrom } from '../src/day/random.js';
import { atLeast, exposedTo, hotSpots, type Lying } from '../src/ward/outbreak.js';

const hour = 3_600_000;
const lying = (admissionId: number, bedId: number, roomId: number, from: number, to: number): Lying => ({
  admissionId,
  bedId,
  roomId,
  from: from * hour,
  to: to * hour,
});

describe('phase 13: major diseases', () => {
  it('P13-16 counts shared hours from the first contagious moment, in each room, and the next in each bed', () => {
    const source = [lying(1, 10, 1, 0, 20), lying(1, 20, 2, 20, 40)];
    const others = [
      lying(2, 11, 1, 5, 15), // beside, for 5 contagious hours
      lying(3, 21, 2, 30, 90), // beside after the move
      lying(4, 10, 1, 30, 50), // next in the first bed
      lying(5, 10, 1, 60, 70), // the one after next
      lying(6, 20, 2, 40 + 49, 100), // too late for this germ
      lying(7, 11, 1, 0, 9), // left before it was contagious
      lying(8, 30, 3, 0, 90), // another room
      lying(2, 21, 2, 20, 25), // met again in the second room
    ];
    const found = exposedTo(source, others, { contagiousFrom: 10 * hour, surfaceDays: 2 });
    expect(found.map(({ admissionId, hours, nextInBed }) => [admissionId, hours, nextInBed])).toEqual([
      [4, 0, true],
      [2, 10, false],
      [3, 10, false],
    ]);
  });

  it('P13-17 the chance is exact', () => {
    const ways = [1, 6, 15, 20, 15, 6, 1];
    for (let least = 0; least <= 6; least++) {
      const exact = ways.reduce((sum, way, k) => (k >= least ? sum + way * 0.3 ** k * 0.7 ** (6 - k) : sum), 0);
      expect(atLeast(least, 6, 0.3)).toBeCloseTo(exact, 10);
    }
  });

  it('P13-17 names a room where cases gather, and almost never one by chance', () => {
    const random = randomFrom(11);
    const play = (risk: number) => {
      const weights = Array.from({ length: 12 }, (_, room) => (room === 4 ? risk : 1));
      const total = weights.reduce((sum, one) => sum + one, 0);
      const cases = weights.map(() => 0);
      for (let one = 0; one < 20; one++) {
        let left = random() * total;
        cases[weights.findIndex((weight) => (left -= weight) < 0)]++;
      }
      return hotSpots(cases.map((count, roomId) => ({ roomId, wardId: 1, nights: 100, cases: count })));
    };
    const rounds = Array.from({ length: 1000 }, () => play(1));
    const alarms = rounds.filter((spots) => spots.length).length / 1000;
    const caught = Array.from({ length: 1000 }, () => play(8)).filter((spots) =>
      spots.some(({ roomId }) => roomId === 4),
    ).length;
    const some = Array.from({ length: 1000 }, () => play(4)).filter((spots) =>
      spots.some(({ roomId }) => roomId === 4),
    ).length;
    console.log({ falseAlarms: alarms, caughtAtEightTimes: caught / 1000, caughtAtFourTimes: some / 1000 });
    expect(alarms).toBeLessThanOrEqual(0.05);
    expect(caught / 1000).toBeGreaterThan(0.8);
  });

  it('P13-17 compares rooms only inside their own ward', () => {
    const room = (roomId: number, wardId: number, cases: number) => ({ roomId, wardId, nights: 100, cases });
    // Every room of the intensive ward has many. None stands out there.
    expect(hotSpots([room(1, 1, 6), room(2, 1, 6), room(3, 2, 0), room(4, 2, 1)])).toEqual([]);
    expect(hotSpots([room(1, 1, 9)])).toEqual([]);
  });
});
