import { randomUUID } from 'node:crypto';
import { searchable } from '../common/arabic.js';
import { localDay } from '../common/clock.js';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { fillPairs } from './medicines.js';

const day = 86_400_000;

/** Printed under every paper of an invented clinic. It is also how one is told from a real clinic. */
export const inventedFooter = 'بيانات غير حقيقية، وليست نصيحة طبية';
/** No phone company in Egypt uses these, so a number that starts otherwise belongs to a real person. */
export const inventedPhones = ['+2018', '+2019'];
export const clinicName = 'عيادة الزرافة للأطفال';

/** An invented clinic for trying the app. No person here is real. */
export async function fillClinic(db: PrismaClient, passwordHash = '!', timezone = 'Africa/Cairo'): Promise<void> {
  // The clinic's day, as in the month that follows. Just after midnight the world's is still yesterday.
  const today = new Date(localDay(new Date(), timezone));
  const daysFromNow = (days: number, hour = 0, minute = 0) =>
    new Date(today.getTime() + days * day + (hour * 60 + minute) * 60_000);

  await db.$transaction(
    async (tx) => {
      await tx.setting.createMany({
        data: [
          { key: 'clinic_name', value: clinicName },
          { key: 'print_footer', value: inventedFooter },
        ],
      });

      // Without a password, "!" is no valid hash, so nobody can sign in with one.
      const staff = (username: string, name: string, role: Prisma.UserCreateInput['role'], rest = {}) =>
        tx.user.create({
          data: { username, name, role, passwordHash, mustChangePassword: false, ...rest },
        });
      const owner = await staff('owner', 'سلمى الشريف', 'OWNER', {
        title: 'د.',
        isPractitioner: true,
      });
      await staff('manager', 'هاني فؤاد', 'MANAGER');
      const doctor = await staff('doctor', 'ليلى منصور', 'DOCTOR', {
        title: 'د.',
        isPractitioner: true,
      });
      const nurse = await staff('nurse', 'منى سعيد', 'NURSE');
      const desk = await staff('reception', 'نهى عادل', 'RECEPTION');

      // Saturday to Wednesday, 10:00 to 16:00.
      await tx.doctorHour.createMany({
        data: [6, 0, 1, 2, 3].flatMap((weekday) =>
          [doctor, owner].map(({ id }) => ({
            doctorId: id,
            weekday,
            startMinute: 600,
            endMinute: 960,
          })),
        ),
      });

      const penicillins = await tx.drugFamily.create({ data: { name: 'penicillins' } });
      const penicillin = await tx.ingredient.create({
        data: { name: 'amoxicillin', familyId: penicillins.id, isAntibiotic: true },
      });
      const paracetamol = await tx.ingredient.create({
        data: { name: 'paracetamol' },
      });
      const syrup = await tx.medicine.create({
        data: {
          name: 'Sample paracetamol',
          form: 'SYRUP',
          route: 'ORAL',
          strengthLabel: '120 mg / 5 ml',
          perAmount: 5,
          ingredients: {
            create: { ingredientId: paracetamol.id, strengthMg: 120 },
          },
        },
      });
      await tx.medicine.create({
        data: {
          name: 'Sample amoxicillin',
          form: 'SYRUP',
          route: 'ORAL',
          strengthLabel: '125 mg / 5 ml',
          perAmount: 5,
          ingredients: {
            create: { ingredientId: penicillin.id, strengthMg: 125 },
          },
        },
      });

      // Round numbers for trying the check. A real clinic enters and approves its own.
      const limits = {
        route: 'ORAL',
        source: 'Dummy value, not medical advice',
        approvedById: doctor.id,
        approvedAt: daysFromNow(-60),
      } as const;
      await tx.doseRule.createMany({
        data: [
          {
            ...limits,
            ingredientId: paracetamol.id,
            minAgeDays: 90,
            maxAgeDays: 6575,
            minMgKgDay: 30,
            maxMgKgDay: 75,
            maxMgDay: 4000,
          },
          {
            ...limits,
            ingredientId: penicillin.id,
            minAgeDays: 90,
            maxAgeDays: 6575,
            minMgKgDay: 25,
            maxMgKgDay: 90,
            maxMgDay: 3000,
          },
        ],
      });

      await fillPairs(tx);

      // As described in PMC12831249. Approved here only so the app can show due dates.
      const source =
        'Dummy schedule, after BMC Infect Dis 2025 (PMC12831249). A doctor must confirm it before real use';
      const plan: [string, number[]][] = [
        ['BCG', [0]],
        ['Hepatitis B (birth dose)', [0]],
        ['Oral polio (OPV)', [0, 2, 4, 6, 9, 12, 18]],
        ['Pentavalent (DTwP-Hb-Hib)', [2, 4, 6]],
        ['MMR', [12, 18]],
      ];
      const vaccines: Record<string, number> = {};
      for (const [name, months] of plan) {
        const vaccine = await tx.vaccine.create({
          data: {
            name,
            category: 'compulsory',
            isLive: name === 'BCG' || name === 'MMR',
            schedule: {
              create: months.map((month, index) => {
                const age = Math.round(month * 30.4375);
                return {
                  doseNumber: index + 1,
                  dueAgeDays: age,
                  minAgeDays: age,
                  isCompulsory: true,
                  source,
                  validFrom: new Date('2025-01-01'),
                  approvedAt: daysFromNow(-60),
                  approvedById: doctor.id,
                };
              }),
            },
          },
        });
        vaccines[name] = vaccine.id;
      }

      const families: {
        parent: string;
        relationship: 'MOTHER' | 'FATHER';
        patients: [string, 'MALE' | 'FEMALE', number][];
      }[] = [
        {
          parent: 'هدى أحمد',
          relationship: 'MOTHER',
          patients: [
            ['ياسين أحمد محمود', 'MALE', 2600],
            ['ليان أحمد محمود', 'FEMALE', 75],
          ],
        },
        {
          parent: 'مصطفى السيد',
          relationship: 'FATHER',
          patients: [['مريم مصطفى السيد', 'FEMALE', 1500]],
        },
        {
          parent: 'رانيا حسن',
          relationship: 'MOTHER',
          patients: [
            ['آدم كريم حسن', 'MALE', 410],
            ['جنى كريم حسن', 'FEMALE', 1100],
          ],
        },
        {
          parent: 'شريف إبراهيم',
          relationship: 'FATHER',
          patients: [['عمر شريف إبراهيم', 'MALE', 3700]],
        },
      ];
      const kids: { id: number; guardianId: number }[] = [];
      for (const [index, family] of families.entries()) {
        const guardian = await tx.guardian.create({
          data: {
            fullName: family.parent,
            searchName: searchable(family.parent),
            phone: `+2019000000${10 + index}`,
            address: 'عنوان تجريبي',
          },
        });
        for (const [fullName, sex, ageDays] of family.patients) {
          const patient = await tx.patient.create({
            data: {
              fullName,
              searchName: searchable(fullName),
              sex,
              birthDate: daysFromNow(-ageDays),
              allergiesReviewedAt: daysFromNow(-30),
            },
          });
          await tx.patientGuardian.create({
            data: {
              patientId: patient.id,
              guardianId: guardian.id,
              relationship: family.relationship,
              canConsent: true,
            },
          });
          await tx.patient.update({
            where: { id: patient.id },
            data: { primaryGuardianId: guardian.id },
          });
          await tx.consent.createMany({
            data: (['CARE_RECORD', 'REMINDERS'] as const).map((purpose) => ({
              patientId: patient.id,
              guardianId: guardian.id,
              purpose,
              wordingVersion: 'v1',
              givenAt: daysFromNow(-30),
              recordedById: desk.id,
            })),
          });
          kids.push({ id: patient.id, guardianId: guardian.id });
        }
      }
      await tx.allergy.create({
        data: {
          patientId: kids[0].id,
          substance: 'بنسلين',
          familyId: penicillins.id,
          reaction: 'طفح جلدي',
          severity: 'MODERATE',
          recordedById: doctor.id,
        },
      });

      // A finished visit, from the waiting room to the receipt.
      const past = await tx.visit.create({
        data: {
          patientId: kids[0].id,
          doctorId: doctor.id,
          createdById: desk.id,
          status: 'COMPLETED',
          fee: 250,
          startsAt: daysFromNow(-20, 9),
          endsAt: daysFromNow(-20, 9, 20),
          queueDate: daysFromNow(-20),
          queueNumber: 1,
          checkedInAt: daysFromNow(-20, 8, 50),
          calledAt: daysFromNow(-20, 9, 5),
          completedAt: daysFromNow(-20, 9, 25),
          measurement: {
            create: {
              weightKg: 22.4,
              heightCm: 121,
              temperatureC: 38.1,
              takenById: nurse.id,
            },
          },
          payments: {
            create: {
              amount: 250,
              method: 'CASH',
              requestKey: randomUUID(),
              takenById: desk.id,
              paidAt: daysFromNow(-20, 9, 30),
            },
          },
        },
      });
      await tx.consultation.create({
        data: {
          visitId: past.id,
          doctorId: doctor.id,
          symptoms: 'سخونية وكحة منذ يومين',
          plan: 'راحة وسوائل',
          signedAt: daysFromNow(-20, 9, 25),
          diagnoses: { create: { position: 1, label: 'نزلة برد' } },
          prescriptions: {
            create: {
              doctorId: doctor.id,
              createdAt: daysFromNow(-20, 9, 20),
              weightKg: 22.4,
              verifyCode: randomUUID(),
              allergiesCheckedAt: daysFromNow(-20, 9, 20),
              items: {
                create: {
                  position: 1,
                  medicineId: syrup.id,
                  medicineName: 'Sample paracetamol 120 mg / 5 ml',
                  amountPerDose: 10,
                  doseText: '10 مل',
                  timesPerDay: 3,
                  durationDays: 3,
                },
              },
            },
          },
        },
      });

      const batch = await tx.vaccineBatch.create({
        data: {
          vaccineId: vaccines.MMR,
          batchNumber: 'B-1001',
          expiresOn: daysFromNow(300),
          stockMoves: {
            create: { changeBy: 20, reason: 'RECEIVED', userId: nurse.id },
          },
        },
      });
      const dose = await tx.vaccination.create({
        data: {
          patientId: kids[3].id,
          vaccineId: vaccines.MMR,
          doseNumber: 1,
          givenOn: daysFromNow(-30),
          batchId: batch.id,
          givenById: nurse.id,
          recordedById: nurse.id,
        },
      });
      await tx.stockMove.create({
        data: {
          batchId: batch.id,
          changeBy: -1,
          reason: 'GIVEN',
          vaccinationId: dose.id,
          userId: nurse.id,
        },
      });
      await tx.vaccination.create({
        data: {
          patientId: kids[1].id,
          vaccineId: vaccines.BCG,
          doseNumber: 1,
          givenOn: daysFromNow(-70),
          givenElsewhere: true,
          recordedById: desk.id,
        },
      });

      // Tomorrow: one visit booked by reception, one still waiting for approval.
      const next = await tx.visit.create({
        data: {
          patientId: kids[2].id,
          doctorId: doctor.id,
          createdById: desk.id,
          startsAt: daysFromNow(1, 9),
          endsAt: daysFromNow(1, 9, 20),
          fee: 250,
        },
      });
      await tx.visit.create({
        data: {
          patientId: kids[4].id,
          doctorId: doctor.id,
          requestedById: kids[4].guardianId,
          status: 'REQUESTED',
          startsAt: daysFromNow(1, 10),
          endsAt: daysFromNow(1, 10, 20),
        },
      });
      const consent = await tx.consent.findFirstOrThrow({
        where: { patientId: kids[2].id, purpose: 'REMINDERS' },
      });
      await tx.message.create({
        data: {
          patientId: kids[2].id,
          guardianId: kids[2].guardianId,
          consentId: consent.id,
          visitId: next.id,
          channel: 'WHATSAPP',
          template: 'visit_tomorrow',
          sendAt: daysFromNow(0, 16),
          dedupeKey: `visit:${next.id}:${next.startsAt.getTime() / 60_000}`,
        },
      });
      await tx.ledgerEntry.create({
        data: {
          type: 'EXPENSE',
          title: 'مستلزمات',
          amount: 90,
          entryDate: daysFromNow(-20),
          createdById: owner.id,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: owner.id,
          actorName: owner.name,
          action: 'seeded',
          subjectType: 'Clinic',
        },
      });
    },
    { timeout: 30_000 },
  );
}
