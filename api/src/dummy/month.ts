import { createHash, randomUUID } from 'node:crypto';
import { searchable } from '../common/arabic.js';
import { addDays, daysBetween, localDay, localMinute, momentAt, weekday } from '../common/clock.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { PaymentMethod, VisitStatus, VisitType } from '../generated/prisma/enums.js';

const firstNames: [string, 'MALE' | 'FEMALE'][] = [
  ['سيف', 'MALE'],
  ['ملك', 'FEMALE'],
  ['يوسف', 'MALE'],
  ['فريدة', 'FEMALE'],
  ['حمزة', 'MALE'],
  ['تالا', 'FEMALE'],
  ['مالك', 'MALE'],
  ['لارا', 'FEMALE'],
  ['زين', 'MALE'],
  ['سما', 'FEMALE'],
  ['نوح', 'MALE'],
  ['حلا', 'FEMALE'],
  ['إياد', 'MALE'],
  ['روان', 'FEMALE'],
  ['طارق', 'MALE'],
  ['نور', 'FEMALE'],
];
const fathers = ['سامي فؤاد', 'وليد حسين', 'عماد رشدي', 'باسم نبيل', 'حاتم لطفي', 'رامي شوقي', 'أيمن زكي', 'ماجد صبري'];
const mothers = ['دينا', 'سارة', 'منال', 'إيمان', 'ريهام', 'غادة', 'شيماء', 'نجلاء'];
const complaints: [string, string][] = [
  ['سخونية وكحة منذ يومين', 'نزلة برد'],
  ['ألم في الأذن', 'التهاب الأذن الوسطى'],
  ['إسهال منذ يوم', 'نزلة معوية'],
  ['طفح في الجلد', 'حساسية جلدية'],
  ['متابعة النمو', 'نمو طبيعي'],
  ['رشح وعطس وانسداد في الأنف، لا يوجد سخونية', 'نزلة برد'],
  ['وجع في الزور وصعوبة في البلع مع سخونية', 'التهاب اللوزتين'],
  ['إسهال وترجيع ومغص', 'نزلة معوية'],
  ['سخونية ووجع في الودن وترجيع', 'التهاب الأذن الوسطى'],
  ['احمرار في العين مع عماص', 'التهاب ملتحمة العين'],
  ['كحة مع بلغم وإرهاق', 'التهاب الشعب الهوائية'],
  ['سخونية وتكسير في الجسم وصداع وكحة', 'إنفلونزا'],
  ['إمساك ومغص منذ أسبوع', 'إمساك'],
];

/** Even spread without chance, so every load shows the same clinic. */
const pick = (seed: string, below: number): number =>
  createHash('sha256').update(seed).digest().readUInt32BE(0) % below;

/** Adds two months of work and a busy day to the invented clinic, so its pages have something to show. */
export async function fillMonth(db: PrismaClient, zone: string): Promise<void> {
  const today = localDay(new Date(), zone);
  const at = (dayText: string, minute: number) => momentAt(dayText, minute, zone);
  const byName = async (username: string) => (await db.user.findUniqueOrThrow({ where: { username } })).id;
  const [owner, doctor, nurse, desk] = [
    await byName('owner'),
    await byName('doctor'),
    await byName('nurse'),
    await byName('reception'),
  ];

  await db.$transaction(
    async (tx) => {
      await tx.setting.createMany({
        data: [
          { key: 'visit_fee', value: '250' },
          { key: 'clinic_phone', value: '0190 000 0000' },
          { key: 'clinic_address', value: 'عنوان تجريبي' },
        ],
      });
      for (const [index, [first, sex]] of firstNames.entries()) {
        const father = fathers[index % fathers.length];
        const fullName = `${first} ${father}`;
        const parent = `${mothers[index % mothers.length]} ${father.split(' ')[1]}`;
        const phone = `+2019000001${String(index % fathers.length).padStart(2, '0')}`;
        const guardian = await tx.guardian.upsert({
          where: { phone },
          update: {},
          create: { fullName: parent, searchName: searchable(parent), phone, address: 'عنوان تجريبي' },
        });
        const birthDate = new Date(addDays(today, -(120 + pick(`age${index}`, 3600))));
        const patient = await tx.patient.create({
          data: { fullName, searchName: searchable(fullName), sex, birthDate, allergiesReviewedAt: at(today, 0) },
        });
        await tx.patientGuardian.create({
          data: { patientId: patient.id, guardianId: guardian.id, relationship: 'MOTHER', canConsent: true },
        });
        await tx.patient.update({ where: { id: patient.id }, data: { primaryGuardianId: guardian.id } });
        await tx.consent.create({
          data: {
            patientId: patient.id,
            guardianId: guardian.id,
            purpose: 'CARE_RECORD',
            wordingVersion: 'v1',
            givenAt: at(today, 0),
            recordedById: desk,
          },
        });
      }

      const patients = await tx.patient.findMany({ orderBy: { id: 'asc' } });
      const middle = await tx.growthReference.findMany({ where: { indicator: { not: 'HEAD_FOR_AGE' } } });
      // One patient who slowly leaves their own weight curve, for the early warnings.
      const thinner = patients.find(({ birthDate }) => birthDate < new Date(addDays(today, -700)))!;
      /** Close to the middle of the reference for that age, a little above or below for each patient. */
      const sizeOf = (patient: (typeof patients)[number], dayText: string) => {
        const lately = 280 - daysBetween(new Date(dayText), new Date(today));
        const size = patient.id === thinner.id && lately > 0 ? 1.06 - lately * 0.0008 : 1;
        const age = (Date.parse(dayText) - patient.birthDate.getTime()) / 86_400_000;
        const near = (indicator: string, share: number) => {
          const rows = middle.filter((row) => row.indicator === indicator && row.sex === patient.sex);
          const row = rows.reduce((best, one) =>
            Math.abs(one.ageDays - age) < Math.abs(best.ageDays - age) ? one : best,
          );
          return Number(row.m) * (1 + (pick(`${indicator}${patient.id}`, 13) - 6) * share);
        };
        return {
          weightKg: (near('WEIGHT_FOR_AGE', 0.015) * size).toFixed(1),
          heightCm: near('HEIGHT_FOR_AGE', 0.005).toFixed(1),
        };
      };

      interface Plan {
        day: string;
        minute: number;
        patientId: number;
        status: VisitStatus;
        number?: number;
        type?: VisitType;
        doctorId?: number;
        arrived?: number;
        called?: number;
        length?: number;
        illness?: number;
      }
      const add = async (plan: Plan) => {
        const { day, minute, patientId, status, number, type = 'ROUTINE', doctorId = doctor } = plan;
        const patient = patients.find(({ id }) => id === patientId)!;
        const seed = `${day}${minute}${patientId}`;
        const arrived = number !== undefined;
        const called = status === 'WITH_DOCTOR' || status === 'COMPLETED';
        const done = status === 'COMPLETED';
        const arrivedAt = plan.arrived ?? minute - 5;
        const calledAt = plan.called ?? arrivedAt + 4 + pick(`wait${seed}`, 22);
        const doneAt = calledAt + (plan.length ?? 15);
        const fee = type === 'FOLLOW_UP' ? 100 : 250;
        const visit = await tx.visit.create({
          data: {
            patientId,
            doctorId,
            createdById: desk,
            type,
            status,
            fee,
            startsAt: at(day, minute),
            endsAt: at(day, minute + 15),
            // Booked some days before, or earlier today.
            createdAt: at(addDays(day, -pick(`ahead${seed}`, 9)), 540),
            queueDate: arrived ? new Date(day) : null,
            queueNumber: number,
            checkedInAt: arrived ? at(day, arrivedAt) : null,
            calledAt: called ? at(day, calledAt) : null,
            completedAt: done ? at(day, doneAt) : null,
            ...(status === 'CANCELLED' && {
              cancelledAt: at(day, minute - 120),
              cancelledById: desk,
              cancelReason: 'اعتذرت الأسرة',
            }),
            ...(arrived && {
              measurement: { create: { ...sizeOf(patient, day), takenById: nurse, takenAt: at(day, minute) } },
            }),
          },
        });
        if (!done) return;
        await tx.payment.create({
          data: {
            visitId: visit.id,
            amount: fee,
            method: (['CASH', 'CASH', 'CARD', 'WALLET'] satisfies PaymentMethod[])[pick(`pay${seed}`, 4)],
            requestKey: randomUUID(),
            takenById: desk,
            paidAt: at(day, doneAt + 2),
          },
        });
        const [symptoms, label] = complaints[plan.illness ?? pick(`note${seed}`, complaints.length)];
        await tx.consultation.create({
          data: {
            visitId: visit.id,
            doctorId,
            symptoms,
            plan: 'راحة وسوائل ومتابعة',
            signedAt: at(day, doneAt),
            diagnoses: { create: { position: 1, label } },
          },
        });
      };

      // Growth over the first year, for the growth chart of one patient.
      const baby = patients[3];
      for (const months of [2, 4, 6, 9, 12]) {
        const day = addDays(baby.birthDate.toISOString().slice(0, 10), Math.round(months * 30.4375));
        await add({ day, minute: 660, patientId: baby.id, status: 'COMPLETED', number: 41, type: 'VACCINATION' });
      }

      // Before opening, and with a number of its own, so it meets no other visit of that day.
      for (const back of [270, 215, 160, 110, 70, 38]) {
        const plan = { minute: 540, status: 'COMPLETED', number: 40, type: 'FOLLOW_UP' } as const;
        await add({ ...plan, day: addDays(today, -back), patientId: thinner.id });
      }

      // Older doses, copied from the patients's cards. A few patients missed one.
      const doses = await tx.vaccineSchedule.findMany({ orderBy: [{ vaccineId: 'asc' }, { doseNumber: 'asc' }] });
      const known = new Set(
        (await tx.vaccination.findMany()).map((one) => `${one.patientId}:${one.vaccineId}:${one.doseNumber}`),
      );
      const copied = patients.flatMap(({ id: patientId, birthDate }) =>
        doses.flatMap(({ vaccineId, doseNumber, dueAgeDays }) => {
          const missed = pick(`missed${patientId}:${vaccineId}`, 14) === 0;
          const givenOn = new Date(birthDate.getTime() + (dueAgeDays + 3) * 86_400_000);
          if (missed || givenOn > new Date(addDays(today, -2))) return [];
          if (known.has(`${patientId}:${vaccineId}:${doseNumber}`)) return [];
          return [{ patientId, vaccineId, doseNumber, givenOn, givenElsewhere: true, recordedById: desk }];
        }),
      );
      await tx.vaccination.createMany({ data: copied });
      for (const [index, { id: vaccineId }] of (await tx.vaccine.findMany({ orderBy: { id: 'asc' } })).entries()) {
        await tx.vaccineBatch.create({
          data: {
            vaccineId,
            batchNumber: `B-${1010 + index}`,
            expiresOn: new Date(addDays(today, index === 2 ? 40 : 200 + index * 30)),
            stockMoves: { create: { changeBy: index === 3 ? 4 : 12 + index * 3, reason: 'RECEIVED', userId: nurse } },
          },
        });
      }

      // The last two months, on the days the clinic works.
      for (let back = 63; back >= 1; back--) {
        const day = addDays(today, -back);
        if ([4, 5].includes(weekday(day)) || back === 20) continue;
        const visits = 4 + pick(`count${day}`, 5);
        let number = 0;
        let free = 0;
        for (let index = 0; index < visits; index++) {
          // Steps of seven never meet the same patient twice in one day.
          const { id: patientId, birthDate } = patients[(pick(day, patients.length) + index * 7) % patients.length];
          if (birthDate > new Date(day)) continue;
          // A few families often forget, the others rarely.
          const chance = pick(`state${day}${index}`, 24);
          const forgets = pick(`forgets${patientId}`, 4) === 0 ? 9 : 1;
          const status: VisitStatus = chance < forgets ? 'NO_SHOW' : chance > 21 ? 'CANCELLED' : 'COMPLETED';
          const type: VisitType = index % 3 === 2 ? 'FOLLOW_UP' : 'ROUTINE';
          // One doctor sees one patient at a time, and first visits last longer.
          const arrived = 600 + index * 20 - 14 + pick(`arrived${day}${index}`, 22);
          const called = Math.max(arrived + 1, free);
          const length = (type === 'FOLLOW_UP' ? 6 : 12) + pick(`length${day}${index}`, type === 'FOLLOW_UP' ? 9 : 18);
          if (status === 'COMPLETED') free = called + length + 1;
          await add({
            day,
            minute: 600 + index * 20,
            patientId,
            status,
            number: status === 'COMPLETED' ? ++number : undefined,
            type,
            arrived,
            called,
            length,
            // This week many patients have the same stomach illness.
            illness: back <= 6 && pick(`ill${day}${index}`, 10) < 7 ? 2 : undefined,
          });
        }
        await tx.queueDay.create({ data: { day: new Date(day), lastNumber: Math.max(1, number) } });
      }

      // Today: some are done, one is with the doctor, some wait and some are still to come.
      // The day is built around the present moment, and the doctor runs late.
      const minute = localMinute(new Date(), zone);
      const first = Math.floor(Math.min(Math.max(minute - 125, 0), 1190) / 5) * 5;
      const hours = { startMinute: Math.min(first, 600), endMinute: Math.min(Math.max(first + 330, 960), 1440) };
      await tx.doctorHour.deleteMany({ where: { doctorId: doctor, weekday: weekday(today) } });
      await tx.doctorHour.create({ data: { doctorId: doctor, weekday: weekday(today), ...hours } });
      const states: VisitStatus[] = [
        ...Array<VisitStatus>(3).fill('COMPLETED'),
        'WITH_DOCTOR',
        ...Array<VisitStatus>(3).fill('CHECKED_IN'),
        ...Array<VisitStatus>(4).fill('SCHEDULED'),
      ];
      for (const [index, status] of states.entries()) {
        const number = status === 'SCHEDULED' ? undefined : index + 1;
        await add({
          day: today,
          minute: first + index * 20,
          patientId: patients[6 + index].id,
          status,
          number,
          called: status === 'WITH_DOCTOR' ? first + 113 : undefined,
        });
      }
      await tx.queueDay.create({ data: { day: new Date(today), lastNumber: 7 } });

      for (const [back, title, amount] of [
        [25, 'إيجار', 6000],
        [18, 'كهرباء', 750],
        [9, 'مستلزمات طبية', 1320],
        [3, 'نظافة', 400],
      ] as const) {
        const entryDate = new Date(addDays(today, -back));
        await tx.ledgerEntry.create({ data: { type: 'EXPENSE', title, amount, entryDate, createdById: owner } });
      }
    },
    { timeout: 60_000 },
  );
}
