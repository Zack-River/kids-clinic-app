import { createHash, randomUUID } from 'node:crypto';
import { searchable } from '../common/arabic.js';
import { addDays, localDay, momentAt, weekday } from '../common/clock.js';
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
];

/** Even spread without chance, so every reset shows the same clinic. */
const pick = (seed: string, below: number): number =>
  createHash('sha256').update(seed).digest().readUInt32BE(0) % below;

/** Adds a month of work and a busy day to the invented clinic, so its pages have something to show. */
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
          { key: 'clinic_phone', value: '0100 000 0000' },
          { key: 'clinic_address', value: 'عنوان تجريبي' },
        ],
      });
      for (const [index, [first, sex]] of firstNames.entries()) {
        const father = fathers[index % fathers.length];
        const fullName = `${first} ${father}`;
        const parent = `${mothers[index % mothers.length]} ${father.split(' ')[1]}`;
        const phone = `+2010000001${String(index % fathers.length).padStart(2, '0')}`;
        const guardian = await tx.guardian.upsert({
          where: { phone },
          update: {},
          create: { fullName: parent, searchName: searchable(parent), phone, address: 'عنوان تجريبي' },
        });
        const birthDate = new Date(addDays(today, -(120 + pick(`age${index}`, 3600))));
        const child = await tx.child.create({
          data: { fullName, searchName: searchable(fullName), sex, birthDate, allergiesReviewedAt: at(today, 0) },
        });
        await tx.childGuardian.create({
          data: { childId: child.id, guardianId: guardian.id, relationship: 'MOTHER', canConsent: true },
        });
        await tx.child.update({ where: { id: child.id }, data: { primaryGuardianId: guardian.id } });
        await tx.consent.create({
          data: {
            childId: child.id,
            guardianId: guardian.id,
            purpose: 'CARE_RECORD',
            wordingVersion: 'demo-1',
            givenAt: at(today, 0),
            recordedById: desk,
          },
        });
      }

      const children = await tx.child.findMany({ orderBy: { id: 'asc' } });
      const middle = await tx.growthReference.findMany({ where: { indicator: { not: 'HEAD_FOR_AGE' } } });
      /** Close to the middle of the reference for that age, a little above or below for each child. */
      const sizeOf = (child: (typeof children)[number], dayText: string) => {
        const age = (Date.parse(dayText) - child.birthDate.getTime()) / 86_400_000;
        const near = (indicator: string, share: number) => {
          const rows = middle.filter((row) => row.indicator === indicator && row.sex === child.sex);
          const row = rows.reduce((best, one) =>
            Math.abs(one.ageDays - age) < Math.abs(best.ageDays - age) ? one : best,
          );
          return Number(row.m) * (1 + (pick(`${indicator}${child.id}`, 13) - 6) * share);
        };
        return {
          weightKg: near('WEIGHT_FOR_AGE', 0.015).toFixed(1),
          heightCm: near('HEIGHT_FOR_AGE', 0.005).toFixed(1),
        };
      };

      interface Plan {
        day: string;
        minute: number;
        childId: number;
        status: VisitStatus;
        number?: number;
        type?: VisitType;
        doctorId?: number;
      }
      const add = async ({ day, minute, childId, status, number, type = 'ROUTINE', doctorId = doctor }: Plan) => {
        const child = children.find(({ id }) => id === childId)!;
        const seed = `${day}${minute}${childId}`;
        const arrived = number !== undefined;
        const called = status === 'WITH_DOCTOR' || status === 'COMPLETED';
        const done = status === 'COMPLETED';
        const wait = 4 + pick(`wait${seed}`, 22);
        const fee = type === 'FOLLOW_UP' ? 100 : 250;
        const visit = await tx.visit.create({
          data: {
            childId,
            doctorId,
            createdById: desk,
            type,
            status,
            fee,
            startsAt: at(day, minute),
            endsAt: at(day, minute + 15),
            queueDate: arrived ? new Date(day) : null,
            queueNumber: number,
            checkedInAt: arrived ? at(day, minute - 5) : null,
            calledAt: called ? at(day, minute - 5 + wait) : null,
            completedAt: done ? at(day, minute + 10 + wait) : null,
            ...(status === 'CANCELLED' && {
              cancelledAt: at(day, minute - 120),
              cancelledById: desk,
              cancelReason: 'اعتذرت الأسرة',
            }),
            ...(arrived && {
              measurement: { create: { ...sizeOf(child, day), takenById: nurse, takenAt: at(day, minute) } },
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
            paidAt: at(day, minute + 12 + wait),
          },
        });
        const [symptoms, label] = complaints[pick(`note${seed}`, complaints.length)];
        await tx.consultation.create({
          data: {
            visitId: visit.id,
            doctorId,
            symptoms,
            plan: 'راحة وسوائل ومتابعة',
            signedAt: at(day, minute + 10 + wait),
            diagnoses: { create: { position: 1, label } },
          },
        });
      };

      // Growth over the first year, for the growth chart of one child.
      const baby = children[3];
      for (const months of [2, 4, 6, 9, 12]) {
        const day = addDays(baby.birthDate.toISOString().slice(0, 10), Math.round(months * 30.4375));
        await add({ day, minute: 660, childId: baby.id, status: 'COMPLETED', number: 1, type: 'VACCINATION' });
      }

      // Older doses, copied from the children's cards. A few children missed one.
      const doses = await tx.vaccineSchedule.findMany({ orderBy: [{ vaccineId: 'asc' }, { doseNumber: 'asc' }] });
      const known = new Set(
        (await tx.vaccination.findMany()).map((one) => `${one.childId}:${one.vaccineId}:${one.doseNumber}`),
      );
      const copied = children.flatMap(({ id: childId, birthDate }) =>
        doses.flatMap(({ vaccineId, doseNumber, dueAgeDays }) => {
          const missed = pick(`missed${childId}:${vaccineId}`, 14) === 0;
          const givenOn = new Date(birthDate.getTime() + (dueAgeDays + 3) * 86_400_000);
          if (missed || givenOn > new Date(addDays(today, -2))) return [];
          if (known.has(`${childId}:${vaccineId}:${doseNumber}`)) return [];
          return [{ childId, vaccineId, doseNumber, givenOn, givenElsewhere: true, recordedById: desk }];
        }),
      );
      await tx.vaccination.createMany({ data: copied });
      for (const [index, { id: vaccineId }] of (await tx.vaccine.findMany({ orderBy: { id: 'asc' } })).entries()) {
        await tx.vaccineBatch.create({
          data: {
            vaccineId,
            batchNumber: `DEMO-${10 + index}`,
            expiresOn: new Date(addDays(today, index === 2 ? 40 : 200 + index * 30)),
            stockMoves: { create: { changeBy: index === 3 ? 4 : 12 + index * 3, reason: 'RECEIVED', userId: nurse } },
          },
        });
      }

      // The last month, on the days the clinic works.
      for (let back = 32; back >= 1; back--) {
        const day = addDays(today, -back);
        if ([4, 5].includes(weekday(day)) || back === 20) continue;
        const visits = 4 + pick(`count${day}`, 5);
        let number = 0;
        for (let index = 0; index < visits; index++) {
          // Steps of seven never meet the same child twice in one day.
          const { id: childId, birthDate } = children[(pick(day, children.length) + index * 7) % children.length];
          if (birthDate > new Date(day)) continue;
          const chance = pick(`state${day}${index}`, 12);
          const status: VisitStatus = chance === 0 ? 'NO_SHOW' : chance === 1 ? 'CANCELLED' : 'COMPLETED';
          await add({
            day,
            minute: 600 + index * 20,
            childId,
            status,
            number: status === 'COMPLETED' ? ++number : undefined,
            type: index % 3 === 2 ? 'FOLLOW_UP' : 'ROUTINE',
          });
        }
        await tx.queueDay.create({ data: { day: new Date(day), lastNumber: Math.max(1, number) } });
      }

      // Today: some are done, one is with the doctor, some wait and some are still to come.
      const states: VisitStatus[] = [
        ...Array<VisitStatus>(3).fill('COMPLETED'),
        'WITH_DOCTOR',
        ...Array<VisitStatus>(3).fill('CHECKED_IN'),
        ...Array<VisitStatus>(4).fill('SCHEDULED'),
      ];
      for (const [index, status] of states.entries()) {
        const number = status === 'SCHEDULED' ? undefined : index + 1;
        await add({ day: today, minute: 600 + index * 20, childId: children[6 + index].id, status, number });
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
