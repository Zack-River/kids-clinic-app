import { randomFrom } from '../src/day/random.js';
import { guess, keyOf, learn, type Past, type Trial, tryOut } from '../src/illness/guess.js';
import { illnesses, symptoms } from '../src/illness/known.js';
import { readSymptoms } from '../src/illness/read.js';
import { TestClinic } from './client.js';

const read = (text: string) => {
  const { has, hasNot } = readSymptoms(text);
  return [[...has].toSorted(), [...hasNot].toSorted()];
};

/** What patients of each illness really have in this invented place. The method never sees these numbers. */
function patients(count: number, random: () => number, twist: number): (Past & { has: string[] })[] {
  const truth = illnesses.map(({ code, most, some }) => ({
    code,
    share: 0.2 + random(),
    chances: new Map([
      ...some
        .split(' ')
        .filter(Boolean)
        .map((id) => [id, 0.05 + twist * random()] as const),
      ...most.split(' ').map((id) => [id, 0.95 - twist * random()] as const),
    ]),
  }));
  const all = truth.reduce((sum, { share }) => sum + share, 0);
  return Array.from({ length: count }, (_, index) => {
    let left = random() * all;
    const one = truth.find(({ share }) => (left -= share) < 0) ?? truth[0];
    // Someone very ill has most symptoms at once, so they are not independent, as in real life.
    const ill = random() < 0.5 ? 0.6 : 1.2;
    const has = [...one.chances].flatMap(([id, chance]) => (random() < Math.min(0.97, chance * ill) ? [id] : []));
    for (const { id, isDanger } of symptoms) if (!isDanger && random() < 0.01 && !has.includes(id)) has.push(id);
    return { label: one.code, code: one.code, has, ageYears: random() * 70, daysAgo: count - index };
  });
}

describe('phase 16: what it may be', () => {
  it('P16-15 finds symptoms in Arabic, Egyptian and English, and understands "no"', () => {
    expect(read('سخونية وكحة منذ يومين')).toEqual([['cough', 'fever'], []]);
    expect(read('ألم في الأذن')).toEqual([['ear'], []]);
    expect(read('عنده وجع في البطن وإسهال، مفيش سخونية')).toEqual([['belly', 'diarrhoea'], ['fever']]);
    expect(read('بدون سخونية أو كحة. رشح شديد')).toEqual([['runny'], ['cough', 'fever']]);
    expect(read('Sore throat, no fever or cough but runny nose')).toEqual([
      ['runny', 'throat'],
      ['cough', 'fever'],
    ]);
    expect(read('Fever for 3 days. Denies vomiting')).toEqual([['fever'], ['vomit']]);
    expect(read('حرقان في البول وكثرة التبول')).toEqual([['often', 'urine'], []]);
    expect(read('لا يتبول منذ أمس')).toEqual([['dry'], []]);
    expect(read('متابعة النمو')).toEqual([[], []]);
    expect(read('')).toEqual([[], []]);
    // Every word in the list finds its own symptom.
    for (const { id, words } of symptoms)
      for (const word of words) expect(`${word}: ${[...readSymptoms(`x ${word} y`).has]}`).toContain(id);
  });

  it('P16-16 names usual illnesses before it has seen a single note, and says when it does not know', () => {
    const fresh = learn([]);
    const first = (text: string, ageYears = 6) => guess(fresh, { ...readSymptoms(text), ageYears })[0];
    expect(first('رشح وعطس وانسداد في الأنف').code).toBe('J00');
    expect(first('إسهال وترجيع ومغص').code).toBe('A09');
    expect(first('burning urination and frequent urination', 30).code).toBe('N39');
    expect(first('وجع في الودن وسخونية').code).toBe('H66');
    expect(first('red eyes, sticky eyes').code).toBe('H10');
    expect(first('إسهال وترجيع ومغص').because.toSorted()).toEqual(['belly', 'diarrhoea', 'vomit']);
    // One symptom that fits many illnesses gives no clear answer.
    expect(first('سخونية').chance).toBeLessThan(0.5);
    expect(guess(fresh, { ...readSymptoms('متابعة'), ageYears: 5 })).toEqual([]);
    // "No fever" speaks against an illness that brings one.
    const chance = (text: string, code: string) =>
      guess(fresh, { ...readSymptoms(text), ageYears: 6 }).find((one) => one.code === code)!.chance;
    expect(chance('وجع في الزور، لا يوجد سخونية', 'J03')).toBeLessThan(chance('وجع في الزور', 'J03'));
  });

  it('P16-17 learns illnesses that are not in the list, and forgets old seasons', () => {
    const note = (label: string, has: string[], daysAgo: number): Past => ({
      label,
      code: null,
      has,
      ageYears: 5,
      daysAgo,
    });
    const own = Array.from({ length: 12 }, (_, index) => note('حساسية القمح', ['belly', 'rash', 'tired'], index));
    const seen = { has: new Set(['belly', 'rash', 'tired']), hasNot: new Set<string>(), ageYears: 5 };
    expect(guess(learn(own), seen)[0]).toMatchObject({ nameAr: 'حساسية القمح', seen: 12 });
    expect(guess(learn(own.slice(0, 7)), seen).some(({ key }) => key.startsWith('label:'))).toBe(false);
    // Two illnesses that look the same: the one of this season comes first.
    const both = (fluAgo: number, coldAgo: number) =>
      learn([
        ...Array.from({ length: 40 }, () => note('إنفلونزا', ['fever', 'cough'], fluAgo)),
        ...Array.from({ length: 40 }, () => note('نزلة برد', ['fever', 'cough'], coldAgo)),
      ]);
    const now = { has: new Set(['fever', 'cough']), hasNot: new Set<string>(), ageYears: 5 };
    expect(guess(both(5, 300), now)[0].code).toBe('J11');
    expect(guess(both(300, 5), now)[0].code).toBe('J00');
    expect([keyOf('Otitis Media', null), keyOf('أي اسم', 'h66.9'), keyOf('نزلة برد', null)]).toEqual([
      'H66',
      'H66',
      'J00',
    ]);
  });

  it('P16-18 is right far more often than naming the most usual illness, and is never surer than it should be', () => {
    const random = randomFrom(7);
    const bins = Array.from({ length: 5 }, () => ({ sure: 0, right: 0, count: 0 }));
    const trials: Trial[] = [];
    for (let place = 0; place < 8; place++) {
      const notes = patients(1200, random, 0.5);
      trials.push(tryOut(notes)!);
      const learned = learn(notes.slice(0, 900));
      for (const one of notes.slice(900)) {
        const [best] = guess(learned, { has: new Set(one.has), hasNot: new Set(), ageYears: one.ageYears });
        if (!best) continue;
        const bin = bins[Math.min(4, Math.floor(best.chance * 5))];
        bin.count++;
        bin.sure += best.chance;
        if (best.code === one.code) bin.right++;
      }
    }
    const mean = (key: 'first' | 'inThree' | 'always') =>
      trials.reduce((sum, one) => sum + one[key], 0) / trials.length;
    const seen = bins.map(({ sure, right, count }) => [count, +(sure / count).toFixed(2), +(right / count).toFixed(2)]);
    if (process.env.SHOW) console.log(mean('first'), mean('inThree'), mean('always'), JSON.stringify(seen));
    expect(mean('first')).toBeGreaterThan(0.7);
    expect(mean('inThree')).toBeGreaterThan(0.88);
    expect(mean('always')).toBeLessThan(0.2);
    for (const [count, sure, right] of seen) if (count > 60) expect(sure - right).toBeLessThan(0.05);
  });
});

describe('phase 16: what it may be, for one visit', () => {
  let clinic: TestClinic;
  beforeAll(async () => {
    clinic = await TestClinic.open();
  });
  afterAll(() => clinic.close());

  it('P16-19 suggests from the note and the thermometer, and offers nothing minor beside a sign of danger', async () => {
    const doctor = await clinic.as('DOCTOR');
    const visit = await clinic.database.visit.findFirstOrThrow({ where: { measurement: null } });
    const ask = async (text: string) =>
      (await doctor.post(`/visits/${visit.id}/possible-illnesses`, { symptoms: text })).body;
    const usual = await ask('إسهال وترجيع ومغص');
    expect(usual.possible[0]).toMatchObject({ code: 'A09', nameAr: 'نزلة معوية' });
    expect(usual.possible[0].because.map(({ id }: { id: string }) => id)).toContain('diarrhoea');
    expect(usual.learnedFrom).toBeGreaterThan(0);
    expect(usual.possible.length).toBeLessThanOrEqual(4);

    expect(await ask('سخونية مع تشنجات')).toMatchObject({ possible: [], dangers: [{ id: 'fit' }] });
    // What was measured is believed before what was written.
    const measured = { visitId: visit.id, temperatureC: 39.2, takenById: 3 };
    await clinic.database.measurement.create({ data: measured });
    const hot = await ask('وجع في الودن، لا يوجد سخونية');
    expect(hot.found.map(({ id }: { id: string }) => id).toSorted()).toEqual(['ear', 'fever']);
    expect(hot.absent).toEqual([]);
    // A young baby with a fever is never a minor case.
    const { birthDate } = await clinic.database.patient.findUniqueOrThrow({ where: { id: visit.patientId } });
    const born = new Date(visit.startsAt.getTime() - 40 * 86_400_000);
    await clinic.database.patient.update({ where: { id: visit.patientId }, data: { birthDate: born } });
    expect(await ask('رشح')).toMatchObject({ isHotBaby: true, possible: [] });
    await clinic.database.patient.update({ where: { id: visit.patientId }, data: { birthDate } });
    await clinic.database.measurement.delete({ where: { visitId: visit.id } });

    for (const role of ['NURSE', 'RECEPTION'] as const)
      expect(
        (await (await clinic.as(role)).post(`/visits/${visit.id}/possible-illnesses`, { symptoms: 'x' })).status,
      ).toBe(403);
    expect((await doctor.post('/visits/999999/possible-illnesses', { symptoms: 'x' })).status).toBe(404);
  });
});
