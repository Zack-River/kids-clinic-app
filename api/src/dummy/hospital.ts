import { randomUUID } from 'node:crypto';
import { searchable } from '../common/arabic.js';
import { addDays, dayBounds, localDay, momentAt, weekday } from '../common/clock.js';
import { randomFrom } from '../day/random.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { RoomKind } from '../generated/prisma/enums.js';
import { flagOf } from '../orders/orders.service.js';
import { clinicName } from './clinic.js';
import { profiles } from '../setup/profiles.js';
import { checklist } from '../surgery/checklist.js';
import { adviseLevel, scoreOf, type Signs } from '../ward/score.js';

/** Everything here is invented. No name, price or limit belongs to a real person or hospital. */
export interface HospitalSize {
  /** How many of each kind of ward. */
  wards: number;
  theatres: number;
  patients: number;
  /** Days of finished work behind today. */
  past: number;
}
export const smallHospital: HospitalSize = { wards: 1, theatres: 4, patients: 420, past: 120 };
/** About a thousand beds, for measuring speed. */
export const largeHospital: HospitalSize = { wards: 23, theatres: 50, patients: 20_000, past: 120 };

const day = 86_400_000;
const hour = 3_600_000;
const men = ['أحمد', 'محمود', 'خالد', 'سامي', 'طارق', 'حسام', 'وليد', 'عماد', 'نبيل', 'رامي', 'فادي', 'يوسف'];
const women = ['منى', 'سلمى', 'نجلاء', 'هالة', 'رشا', 'دينا', 'إيمان', 'سارة', 'نهى', 'مروة', 'ليلى', 'فاطمة'];
const families = [
  'السيد',
  'عبد الله',
  'حسن',
  'إبراهيم',
  'منصور',
  'فؤاد',
  'الشافعي',
  'سليمان',
  'رزق',
  'مراد',
  'زكي',
  'عوض',
];

type Row = [ar: string, en: string];
const wardKinds: {
  department: string;
  days: number;
  reasons: string[];
  doctor: string;
  perDay: number;
  rooms: [RoomKind, 'ANY' | 'MALE' | 'FEMALE', beds: number, price: number][];
}[] = [
  {
    department: 'Medical ward',
    days: 4,
    perDay: 2.2,
    doctor: 'Internal medicine',
    reasons: ['التهاب رئوي', 'ضبط السكر', 'هبوط في القلب'],
    rooms: [
      ['WARD', 'MALE', 4, 450],
      ['WARD', 'FEMALE', 4, 450],
      ['WARD', 'ANY', 4, 450],
      ['PRIVATE', 'ANY', 1, 1200],
      ['PRIVATE', 'ANY', 1, 1200],
      ['ISOLATION', 'ANY', 1, 1500],
    ],
  },
  {
    department: 'Surgical ward',
    days: 3,
    perDay: 1.2,
    doctor: 'Orthopaedics',
    reasons: ['بعد عملية', 'تجهيز لعملية', 'كسر'],
    rooms: [
      ['WARD', 'MALE', 4, 500],
      ['WARD', 'FEMALE', 4, 500],
      ['WARD', 'ANY', 4, 500],
      ['PRIVATE', 'ANY', 1, 1300],
      ['PRIVATE', 'ANY', 1, 1300],
    ],
  },
  {
    department: 'Children’s ward',
    days: 2.5,
    perDay: 0.9,
    doctor: 'Children',
    reasons: ['نزلة معوية', 'التهاب شعبي'],
    rooms: [
      ['WARD', 'ANY', 4, 450],
      ['WARD', 'ANY', 4, 450],
      ['PRIVATE', 'ANY', 1, 1200],
    ],
  },
  {
    department: 'Intensive care',
    days: 5,
    perDay: 0.7,
    doctor: 'Cardiology',
    reasons: ['جلطة في القلب', 'فشل في التنفس'],
    rooms: [['INTENSIVE', 'ANY', 6, 3500]],
  },
];
const equipment: [...Row, count: number][] = [
  ['منظار', 'Endoscopy tower', 2],
  ['جهاز أشعة متحرك', 'Mobile X-ray', 1],
  ['ميكروسكوب جراحي', 'Surgical microscope', 1],
];
/** `real` is how the true length differs from what is booked. The planner has to find that out. */
const procedures: {
  name: Row;
  in: string;
  minutes: number;
  price: number;
  hasSide?: boolean;
  needs?: string;
  real: number;
}[] = [
  {
    name: ['استئصال المرارة بالمنظار', 'Gallbladder removal'],
    in: 'Internal medicine',
    minutes: 75,
    price: 14000,
    needs: 'Endoscopy tower',
    real: 1.25,
  },
  { name: ['استئصال الزائدة', 'Appendix removal'], in: 'Internal medicine', minutes: 50, price: 9000, real: 1.05 },
  { name: ['إصلاح فتق', 'Hernia repair'], in: 'Internal medicine', minutes: 60, price: 8500, hasSide: true, real: 0.9 },
  {
    name: ['تغيير مفصل الركبة', 'Knee replacement'],
    in: 'Orthopaedics',
    minutes: 120,
    price: 45000,
    hasSide: true,
    real: 1.15,
  },
  {
    name: ['تثبيت كسر', 'Fracture fixation'],
    in: 'Orthopaedics',
    minutes: 90,
    price: 18000,
    hasSide: true,
    needs: 'Mobile X-ray',
    real: 1.3,
  },
  {
    name: ['مياه بيضاء', 'Cataract surgery'],
    in: 'Eye clinic',
    minutes: 30,
    price: 7000,
    hasSide: true,
    needs: 'Surgical microscope',
    real: 0.8,
  },
  { name: ['ولادة قيصرية', 'Caesarean section'], in: 'Women’s health', minutes: 55, price: 12000, real: 1 },
  { name: ['استئصال اللوز', 'Tonsil removal'], in: 'Children', minutes: 40, price: 6000, real: 0.95 },
];
const lab = (
  ar: string,
  en: string,
  unit: string,
  low: number,
  high: number,
  criticalLow: number | null,
  criticalHigh: number | null,
  price: number,
) => ({ nameAr: ar, nameEn: en, kind: 'LAB' as const, unit, low, high, criticalLow, criticalHigh, price });
const scan = (nameAr: string, nameEn: string, price: number) => ({ nameAr, nameEn, kind: 'IMAGING' as const, price });
/** Round example limits. A real laboratory enters its own. */
const tests = [
  lab('هيموجلوبين', 'Haemoglobin', 'g/dL', 12, 16, 7, 20, 60),
  lab('سكر عشوائي', 'Random glucose', 'mg/dL', 70, 140, 50, 400, 40),
  lab('كرياتينين', 'Creatinine', 'mg/dL', 0.6, 1.3, null, 5, 60),
  lab('بوتاسيوم', 'Potassium', 'mmol/L', 3.5, 5.1, 2.8, 6.2, 70),
  lab('صوديوم', 'Sodium', 'mmol/L', 135, 145, 120, 160, 70),
  lab('كرات دم بيضاء', 'White cells', '10⁹/L', 4, 11, 1, 30, 60),
  scan('أشعة صدر', 'Chest X-ray', 200),
  scan('سونار بطن', 'Abdominal ultrasound', 350),
  scan('أشعة مقطعية', 'CT scan', 1500),
];
const complaints = [
  'ألم في الصدر',
  'ضيق تنفس',
  'جرح في اليد',
  'سخونية',
  'ألم في البطن',
  'دوخة',
  'كسر محتمل',
  'صداع شديد',
];

/** Fills the empty parts of a clinic with an invented hospital. Nothing that is there already is changed or removed. */
export async function fillHospital(
  db: PrismaClient,
  {
    timezone,
    passwordHash,
    size = smallHospital,
    seed = 7,
  }: { timezone: string; passwordHash: string; size?: HospitalSize; seed?: number },
): Promise<void> {
  if (await db.room.count()) throw new Error('This place already has rooms and beds, so no hospital is added.');
  const random = randomFrom(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const around = (mean: number, spread: number) => mean + spread * normal();
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  const today = localDay(new Date(now), timezone);
  const at = (moment: number) => new Date(Math.round(moment / 1000) * 1000);

  /** Adds many rows and gives back their numbers, in the same order. Only this program writes meanwhile. */
  const add = async <T extends object>(
    table: {
      createMany(q: { data: T[] }): Promise<unknown>;
      findMany(q: object): Promise<{ id: number }[]>;
      findFirst(q: object): Promise<{ id: number } | null>;
    },
    rows: T[],
  ): Promise<number[]> => {
    const last = await table.findFirst({ orderBy: { id: 'desc' }, select: { id: true } });
    for (let from = 0; from < rows.length; from += 1000)
      await table.createMany({ data: rows.slice(from, from + 1000) });
    const added = await table.findMany({
      where: { id: { gt: last?.id ?? 0 } },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    return added.map(({ id }) => id);
  };

  // The place itself: departments, services and questions from the ready-made hospital.
  const profile = profiles.hospital;
  const departmentOf = new Map<string, number>();
  for (const {
    name: [nameAr, nameEn],
    kind,
    services = [],
  } of profile.departments) {
    const key = { kind_nameEn: { kind, nameEn } };
    const { id } = await db.department.upsert({ where: key, create: { nameAr, nameEn, kind }, update: {} });
    departmentOf.set(nameEn, id);
    if (!(await db.service.count({ where: { departmentId: id } })))
      await db.service.createMany({
        data: services.map(([ar, en, minutes]) => ({
          nameAr: ar,
          nameEn: en,
          minutes,
          price: 150 + minutes * 5,
          departmentId: id,
        })),
      });
  }
  if (!(await db.customField.count())) {
    for (const [
      position,
      { place, name, kind, unit, range, options = [], in: inside, isMedical = true },
    ] of profile.fields.entries())
      await db.customField.create({
        data: {
          place,
          kind,
          unit,
          position,
          isMedical,
          nameAr: name[0],
          nameEn: name[1],
          minimum: range?.[0],
          maximum: range?.[1],
          departmentId: inside ? departmentOf.get(inside) : null,
          options: { create: options.map(([nameAr, nameEn]) => ({ nameAr, nameEn })) },
        },
      });
  }
  const settings = {
    size: profile.size,
    patients: profile.patients,
    modules: profile.modules.join(','),
  };
  for (const [key, value] of Object.entries(settings))
    await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  // A name that the owner chose stays.
  await db.setting.updateMany({
    where: { key: 'clinic_name', value: clinicName },
    data: { value: 'مستشفى الزرافة' },
  });

  // People: two doctors for each clinic, nurses, and two positions that no fixed role covers.
  const clinics = profile.departments.filter(({ kind }) => kind === 'CLINIC').map(({ name }) => name[1]);
  const position = async (nameAr: string, nameEn: string, permissions: string[]) =>
    (
      await db.position.upsert({
        where: { nameEn },
        create: { nameAr, nameEn, permissions: { create: permissions.map((permission) => ({ permission })) } },
        update: {},
      })
    ).id;
  const labJob = await position('فني معمل', 'Lab technician', ['family.read', 'test.read', 'test.result']);
  const theatreJob = await position('منسق عمليات', 'Theatre coordinator', [
    'family.read',
    'bed.read',
    'surgery.read',
    'surgery.plan',
    'surgery.team',
  ]);
  const account = { passwordHash, mustChangePassword: false };
  const doctorRows = clinics
    .flatMap((department, index) =>
      Array.from({ length: 2 * Math.max(1, Math.ceil(size.theatres / 12)) }, (_, own) => ({
        ...account,
        role: 'DOCTOR' as const,
        isPractitioner: true,
        name: `د. ${pick(own % 2 ? women : men)} ${pick(families)}`,
        title: 'د.',
        username: `doctor.${index + 1}.${own + 1}`,
        departmentId: departmentOf.get(department),
      })),
    )
    .map((row) => ({ ...row, name: row.name.slice(3) }));
  const doctorIds = await add(db.user, doctorRows);
  const doctorsOf = (department: string) =>
    doctorIds.filter((_, index) => doctorRows[index].departmentId === departmentOf.get(department));
  await db.doctorHour.createMany({
    data: doctorIds.flatMap((doctorId, index) =>
      [0, 1, 2, 3, 4]
        .filter((one) => (one + index) % 2 === 0)
        .map((one) => ({ doctorId, weekday: one, startMinute: 600, endMinute: 840, slotMinutes: 20 })),
    ),
  });
  const nurseIds = await add(
    db.user,
    Array.from({ length: 6 * size.wards + size.theatres }, (_, index) => ({
      ...account,
      role: 'NURSE' as const,
      name: `${pick(women)} ${pick(families)}`,
      username: `nurse.${index + 1}`,
      departmentId: departmentOf.get(wardKinds[index % wardKinds.length].department),
    })),
  );
  const [labId] = await add(db.user, [
    {
      ...account,
      role: 'NURSE' as const,
      name: 'هاني زكي',
      username: 'lab',
      departmentId: departmentOf.get('Laboratory'),
      positionId: labJob,
    },
    {
      ...account,
      role: 'RECEPTION' as const,
      name: 'نادية عوض',
      username: 'theatre',
      departmentId: departmentOf.get('Operating theatres'),
      positionId: theatreJob,
    },
  ]);
  const desk = await db.user.findFirstOrThrow({ where: { role: 'RECEPTION', positionId: null } });

  const adults = Math.round(size.patients * 0.85);
  const patientRows = Array.from({ length: size.patients }, (_, index) => {
    const sex = random() < 0.5 ? ('MALE' as const) : ('FEMALE' as const);
    const fullName = `${pick(sex === 'MALE' ? men : women)} ${pick(men)} ${pick(families)}`;
    const years = index < adults ? 18 + random() * 70 : random() * 9;
    return {
      fullName,
      searchName: searchable(fullName),
      sex,
      birthDate: new Date(addDays(today, -Math.round(years * 365.25))),
      allergiesReviewedAt: at(now - 100 * day),
    };
  });
  const patientIds = await add(db.patient, patientRows);
  // An adult speaks for themselves. A child has a parent.
  const contacts = await add(
    db.guardian,
    patientRows.map(({ fullName }, index) => {
      const name = index < adults ? fullName : `${pick(women)} ${fullName.split(' ').slice(1).join(' ')}`;
      return { fullName: name, searchName: searchable(name), phone: `+2018${String(10_000_000 + index)}` };
    }),
  );
  await add2(
    db.patientGuardian,
    patientIds.map((patientId, index) => ({
      patientId,
      guardianId: contacts[index],
      relationship: index < adults ? ('SELF' as const) : ('MOTHER' as const),
      canConsent: true,
    })),
  );
  // Only the rows added here are touched.
  await db.$executeRaw`UPDATE patients JOIN patient_guardians ON patient_guardians.patient_id = patients.id
    SET patients.primary_guardian_id = patient_guardians.guardian_id WHERE patients.id BETWEEN ${patientIds[0]} AND ${patientIds.at(-1)!}`;
  const people = patientIds.map((id, index) => ({ id, ...patientRows[index], isChild: index >= adults }));

  // Wards, rooms and beds.
  const roomRows = wardKinds.flatMap(({ department, rooms }, ward) =>
    Array.from({ length: size.wards }, (_, copy) =>
      rooms.map(([kind, guests, beds, nightPrice], index) => ({
        departmentId: departmentOf.get(department)!,
        name: `${ward + 1}${String(copy * rooms.length + index + 1).padStart(2, '0')}`,
        kind,
        guests,
        nightPrice,
        beds,
      })),
    ).flat(),
  );
  const roomIds = await add(
    db.room,
    roomRows.map(({ beds: _, ...room }) => room),
  );
  const bedRows = roomRows.flatMap(({ beds }, index) =>
    Array.from({ length: beds }, (_, bed) => ({ roomId: roomIds[index], label: String(bed + 1) })),
  );
  const bedIds = await add(db.bed, bedRows);
  const beds = bedIds.map((id, index) => {
    const room = roomRows[roomIds.indexOf(bedRows[index].roomId)];
    return { id, ...room, roomId: bedRows[index].roomId, busyUntil: 0 };
  });

  // Stays: a simulation, so that every bed holds one patient at a time.
  type Stay = {
    patient: (typeof people)[number];
    ward: (typeof wardKinds)[number];
    bed: (typeof beds)[number];
    from: number;
    to: number;
    kind: 'EMERGENCY' | 'PLANNED';
  };
  const free = [...people];
  const stays: Stay[] = [];
  const busyUntil = new Map<number, number>();
  const sexIn = new Map<number, { sex: string; until: number }>();
  for (let back = size.past; back >= 0; back--) {
    for (const ward of wardKinds) {
      const arrivals = Array.from({ length: Math.round(ward.perDay * size.wards * (0.6 + 0.8 * random())) });
      for (const _ of arrivals) {
        const from = now - back * day - random() * 20 * hour;
        const isChild = ward.department === 'Children’s ward';
        const patient = pick(free.slice(isChild ? adults : 0, isChild ? undefined : adults));
        if ((busyUntil.get(patient.id) ?? 0) > from) continue;
        const bed = beds.find((one) => {
          if (one.departmentId !== departmentOf.get(ward.department) || one.busyUntil > from) return false;
          const inside = sexIn.get(one.roomId);
          const fits =
            one.guests === 'ANY'
              ? !inside || inside.until <= from || inside.sex === patient.sex
              : one.guests === patient.sex;
          return isChild || one.kind === 'INTENSIVE' || fits;
        });
        if (!bed) continue;
        const to = from + Math.max(0.4, ward.days * Math.exp(0.6 * normal())) * day;
        bed.busyUntil = to + 2 * hour;
        busyUntil.set(patient.id, to + day);
        sexIn.set(bed.roomId, { sex: patient.sex, until: Math.max(sexIn.get(bed.roomId)?.until ?? 0, to) });
        stays.push({ patient, ward, bed, from, to, kind: random() < 0.6 ? 'EMERGENCY' : 'PLANNED' });
      }
    }
  }
  const isOver = ({ to }: Stay) => to < now;
  const doctorFor = new Map(stays.map((stay) => [stay, pick(doctorsOf(stay.ward.doctor))]));
  const admissionIds = await add(
    db.admission,
    stays.map((stay) => ({
      patientId: stay.patient.id,
      openPatientId: isOver(stay) ? null : stay.patient.id,
      departmentId: stay.bed.departmentId,
      doctorId: doctorFor.get(stay)!,
      kind: stay.kind,
      status: isOver(stay) ? ('DISCHARGED' as const) : ('ADMITTED' as const),
      reason: pick(stay.ward.reasons),
      roomKind: stay.bed.kind === 'PRIVATE' ? ('PRIVATE' as const) : stay.bed.kind,
      priority: stay.kind === 'EMERGENCY' ? 2 : 3,
      weightKg: Math.round(stay.patient.isChild ? around(16, 4) : around(78, 12)),
      expectedFrom: at(stay.from),
      expectedTo: at(Math.max(stay.from + ward(stay) * day, isOver(stay) ? 0 : now + 0.4 * day)),
      admittedAt: at(stay.from),
      endedAt: isOver(stay) ? at(stay.to) : null,
      outcome: isOver(stay) ? (random() < 0.93 ? ('HOME' as const) : ('TRANSFERRED' as const)) : null,
      summary: isOver(stay) ? 'تحسنت الحالة' : null,
      createdById: desk.id,
      createdAt: at(stay.from - hour),
    })),
  );
  await add2(
    db.bedStay,
    stays.map((stay, index) => ({
      admissionId: admissionIds[index],
      bedId: stay.bed.id,
      status: isOver(stay) ? ('ENDED' as const) : ('OCCUPIED' as const),
      occupiedBedId: isOver(stay) ? null : stay.bed.id,
      openAdmissionId: isOver(stay) ? null : admissionIds[index],
      startsAt: at(stay.from),
      endsAt: at(isOver(stay) ? stay.to : Math.max(stay.from + ward(stay) * day, now + 0.4 * day)),
      nightPrice: stay.bed.nightPrice,
      placedById: desk.id,
    })),
  );

  // A few of the empty beds are not ready.
  const lying = new Set(stays.filter((stay) => !isOver(stay)).map(({ bed }) => bed.id));
  const empty = beds.filter(({ id }) => !lying.has(id));
  for (const [index, state] of (['CLEANING', 'REPAIR', 'BROKEN', 'REMOVED'] as const).entries())
    await db.bed.updateMany({
      where: { id: { in: empty.filter((_, bed) => bed % 20 === 2 + 5 * index).map(({ id }) => id) } },
      data: { state },
    });

  // Signs of everyone inside, with a few who get worse.
  const signsNow = (sick: number): Signs => ({
    respiration: Math.round(around(16 + 6 * sick, 1.2)),
    oxygen: Math.min(100, Math.round(around(97 - 6 * sick, 0.8))),
    onOxygen: sick > 0.7,
    systolic: Math.round(around(124 - 22 * sick, 7)),
    pulse: Math.round(around(78 + 34 * sick, 6)),
    consciousness: sick > 0.95 ? 'CONFUSED' : 'ALERT',
    temperatureC: Math.round(10 * around(36.8 + 1.2 * sick, 0.2)) / 10,
  });
  const inside = stays.flatMap((stay, index) => (isOver(stay) ? [] : [{ stay, admissionId: admissionIds[index] }]));
  await add2(
    db.vitalSign,
    inside.flatMap(({ stay, admissionId }, index) => {
      const worse = index % 9 === 0 ? 1 : 0.25 * random();
      return [16, 10, 4].map((ago, step) => {
        const signs = signsNow(worse * [0.3, 0.6, 1][step]);
        return {
          ...signs,
          admissionId,
          diastolic: Math.round(signs.systolic * 0.62),
          score: stay.patient.isChild ? null : scoreOf(signs).score,
          takenById: pick(nurseIds),
          takenAt: at(Math.max(stay.from, now - ago * hour * (0.9 + 0.2 * random()))),
        };
      });
    }),
  );
  await add2(
    db.wardNote,
    inside.map(({ stay, admissionId }) => ({
      admissionId,
      authorId: doctorFor.get(stay)!,
      note: 'الحالة مستقرة. تستمر الخطة كما هي.',
      createdAt: at(now - 5 * hour),
    })),
  );
  const medicine = await db.medicine.findFirst({ where: { isActive: true }, orderBy: { id: 'asc' } });
  if (medicine) {
    const given = inside.filter(({ stay }) => !stay.patient.isChild).slice(0, 12 * size.wards);
    const orderIds = await add(
      db.wardMedicine,
      given.map(({ stay, admissionId }) => ({
        admissionId,
        medicineId: medicine.id,
        amountPerDose: 20,
        everyHours: 6,
        startsAt: at(now - 13 * hour),
        endsAt: at(now + 3 * day),
        overrideReason: 'جرعة بالغين',
        orderedById: doctorFor.get(stay)!,
      })),
    );
    await add2(
      db.wardDose,
      orderIds.flatMap((wardMedicineId) =>
        [13, 7].map((ago) => ({
          wardMedicineId,
          dueAt: at(now - ago * hour),
          state: 'GIVEN' as const,
          doneById: pick(nurseIds),
          doneAt: at(now - ago * hour + 10 * 60_000),
        })),
      ),
    );
    // The dose of an hour ago was given too, except to one in four.
    await add2(
      db.wardDose,
      orderIds.flatMap((wardMedicineId, index) =>
        index % 4 === 0
          ? []
          : [
              {
                wardMedicineId,
                dueAt: at(now - hour),
                state: 'GIVEN' as const,
                doneById: nurseIds[index % nurseIds.length],
                doneAt: at(now - hour + 10 * 60_000),
              },
            ],
      ),
    );
  }

  // Patients who still wait for a bed.
  const idle = people.filter(({ id }) => (busyUntil.get(id) ?? 0) < now);
  const waitingFor = idle
    .filter(({ isChild }) => !isChild)
    .slice(0, 7 * size.wards)
    .concat(idle.filter(({ isChild }) => isChild).slice(0, 2 * size.wards));
  const waitingIds = await add(
    db.admission,
    waitingFor.map((patient, index) => {
      const place = patient.isChild ? wardKinds[2] : wardKinds[index % 2];
      return {
        patientId: patient.id,
        openPatientId: patient.id,
        departmentId: departmentOf.get(place.department)!,
        doctorId: pick(doctorsOf(place.doctor)),
        reason: pick(place.reasons),
        kind: 'PLANNED' as const,
        status: 'WAITING' as const,
        roomKind: index % 4 === 3 ? ('PRIVATE' as const) : ('WARD' as const),
        priority: 1 + (index % 4),
        expectedFrom: at(now - (index % 3) * 3 * hour),
        expectedTo: at(now + place.days * day),
        createdById: desk.id,
      };
    }),
  );

  // A few of them have a bed already, once the patient in it has left.
  const promised = new Set<number>();
  await add2(
    db.bedStay,
    waitingFor.flatMap((patient, index) => {
      if (index % 3) return [];
      const place = patient.isChild ? wardKinds[2] : wardKinds[index % 2];
      const next = inside.find(
        ({ stay: { bed, patient: other } }) =>
          bed.departmentId === departmentOf.get(place.department) &&
          (bed.kind === 'WARD' || bed.kind === 'PRIVATE') &&
          other.sex === patient.sex &&
          !promised.has(bed.id),
      );
      if (!next) return [];
      const { bed, from, ward: kind } = next.stay;
      promised.add(bed.id);
      const startsAt = Math.max(from + kind.days * day, now + 0.4 * day) + 6 * hour;
      return [
        {
          admissionId: waitingIds[index],
          openAdmissionId: waitingIds[index],
          bedId: bed.id,
          status: 'RESERVED' as const,
          startsAt: at(startsAt),
          endsAt: at(startsAt + place.days * day),
          nightPrice: bed.nightPrice,
          placedById: desk.id,
        },
      ];
    }),
  );

  // Major diseases: a few by chance, and one room where the same one keeps coming back.
  const diseaseIds = (await db.disease.findMany({ orderBy: { id: 'asc' }, select: { id: true, nameEn: true } })).filter(
    ({ nameEn }) => nameEn !== 'Measles',
  );
  const returning = diseaseIds.find(({ nameEn }) => nameEn === 'Clostridioides difficile') ?? diseaseIds[0];
  if (returning) {
    const long = stays
      .map((stay, index) => ({ stay, admissionId: admissionIds[index], until: Math.min(stay.to, now - hour) }))
      .filter(({ stay, until }) => stay.bed.kind === 'WARD' && until - stay.from > 2.5 * day);
    const [busiest = []] = [...Map.groupBy(long, ({ stay }) => stay.bed.roomId).values()].toSorted(
      (one, two) => two.length - one.length,
    );
    const again = new Set(busiest.slice(-6));
    const spread = long.filter((one, index) => !again.has(one) && index % 14 === 3);
    await add2(
      db.diseaseCase,
      [...again, ...spread].map((one, index) => {
        const foundAt = one.stay.from + (2.1 + 0.3 * (index % 2)) * day;
        return {
          admissionId: one.admissionId,
          diseaseId: again.has(one) ? returning.id : diseaseIds[index % diseaseIds.length].id,
          contagiousFrom: at(foundAt - day),
          foundAt: at(foundAt),
          recordedById: doctorFor.get(one.stay)!,
          createdAt: at(foundAt),
        };
      }),
    );
  }

  // Theatres and what is done in them.
  await db.equipment.createMany({
    data: equipment.map(([nameAr, nameEn, count]) => ({ nameAr, nameEn, count: count * Math.ceil(size.theatres / 4) })),
    skipDuplicates: true,
  });
  const machineOf = new Map((await db.equipment.findMany()).map(({ id, nameEn }) => [nameEn, id]));
  const procedureIds = await add(
    db.procedure,
    procedures.map(({ name: [nameAr, nameEn], in: inside2, minutes, price, hasSide }) => ({
      nameAr,
      nameEn,
      minutes,
      price,
      hasSide,
      departmentId: departmentOf.get(inside2)!,
    })),
  );
  await db.procedureEquipment.createMany({
    data: procedures.flatMap(({ needs }, index) =>
      needs ? [{ procedureId: procedureIds[index], equipmentId: machineOf.get(needs)! }] : [],
    ),
  });
  const theatreIds = await add(
    db.theatre,
    Array.from({ length: size.theatres }, (_, index) => ({
      departmentId: departmentOf.get('Operating theatres')!,
      name: `غرفة ${index + 1}`,
      openMinute: 480,
      closeMinute: 960,
      turnoverMinutes: 20,
    })),
  );
  // Each surgeon has a pace of their own.
  const pace = new Map(doctorIds.map((id) => [id, Math.exp(0.12 * normal())]));
  const operation = (index: number) => {
    const surgeonId = pick(doctorsOf(procedures[index].in));
    return {
      procedureId: procedureIds[index],
      surgeonId,
      side: procedures[index].hasSide ? pick(['LEFT', 'RIGHT'] as const) : ('NONE' as const),
      minutes: procedures[index].minutes,
      price: procedures[index].price,
      createdById: surgeonId,
    };
  };
  const forWomen = (index: number) => procedures[index].name[1] === 'Caesarean section';
  const fit = (index: number, some: typeof people) =>
    forWomen(index) ? some.filter(({ sex }) => sex === 'FEMALE') : some;
  /** Takes the first who can have this procedure out of the list. */
  const takeFit = (index: number, some: typeof people) =>
    some.splice(some.indexOf(fit(index, some)[0] ?? some[0]), 1)[0];
  const pastSurgeries: Prisma.SurgeryCreateManyInput[] = [];
  for (let back = size.past; back >= 1; back--) {
    const text = addDays(today, -back);
    if (weekday(text) === 5) continue;
    for (const theatreId of theatreIds) {
      let minute = 480;
      while (minute < 860 && random() < 0.85) {
        const index = Math.floor(random() * procedures.length);
        const one = operation(index);
        const real = one.minutes * procedures[index].real * pace.get(one.surgeonId)! * Math.exp(0.15 * normal());
        const startsAt = momentAt(text, minute, timezone);
        const entered = startsAt.getTime() + random() * 12 * 60_000;
        pastSurgeries.push({
          ...one,
          patientId: pick(fit(index, people.slice(0, adults))).id,
          theatreId,
          startsAt,
          endsAt: at(startsAt.getTime() + one.minutes * 60_000),
          wantedBy: new Date(text),
          status: 'COMPLETED',
          enteredAt: at(entered),
          leftAt: at(entered + real * 60_000),
          completedAt: at(entered + real * 60_000 + hour),
          report: 'تمت العملية دون مضاعفات',
          createdAt: at(startsAt.getTime() - 6 * day),
        });
        minute += Math.ceil((Math.max(real, one.minutes) + 25) / 5) * 5;
      }
    }
  }
  // Today: each surgeon and each machine is in one place at a time.
  const rested = idle.filter(({ isChild }) => !isChild).slice(7 * size.wards);
  const forToday = rested.splice(0, 3 * size.theatres);
  const queue = [...rested];
  const taken: { who: string; from: number; to: number }[] = [];
  for (const theatreId of theatreIds) {
    let minute = 480;
    for (let tries = 0; tries < 12 && minute < 860 && forToday.length; tries++) {
      const index = Math.floor(random() * procedures.length);
      const one = operation(index);
      const startsAt = momentAt(today, minute, timezone);
      const [from, to] = [startsAt.getTime(), startsAt.getTime() + one.minutes * 60_000];
      const needed = [String(one.surgeonId), ...(procedures[index].needs ? [procedures[index].needs] : [])];
      if (taken.some((busy) => needed.includes(busy.who) && busy.from < to + hour / 2 && from < busy.to + hour / 2))
        continue;
      taken.push(...needed.map((who) => ({ who, from, to })));
      pastSurgeries.push({
        ...one,
        patientId: takeFit(index, forToday).id,
        theatreId,
        startsAt,
        endsAt: at(to),
        wantedBy: new Date(today),
        createdAt: at(from - 6 * day),
        ...(to < now
          ? {
              status: 'COMPLETED',
              enteredAt: startsAt,
              leftAt: at(to),
              completedAt: at(Math.min(now, to + hour)),
              report: 'تمت العملية دون مضاعفات',
            }
          : from < now
            ? { status: 'IN_THEATRE', enteredAt: startsAt }
            : { status: 'SCHEDULED' }),
      });
      minute += Math.ceil((one.minutes + 25) / 5) * 5;
    }
  }
  const pastIds = await add(db.surgery, pastSurgeries);
  const recent = pastIds
    .map((surgeryId, index) => ({ surgeryId, ...pastSurgeries[index] }))
    .slice(-100 * size.theatres);
  await add2(
    db.surgeryMember,
    recent.map(({ surgeryId, theatreId }) => ({
      surgeryId,
      userId: nurseIds[theatreIds.indexOf(theatreId!)],
      part: 'NURSE' as const,
    })),
  );
  const checks = Object.entries(checklist).flatMap(([step, items]) =>
    items.map((item) => ({ step: step as 'SIGN_IN', item })),
  );
  await add2(
    db.safetyCheck,
    recent.flatMap(({ surgeryId, status, enteredAt }) =>
      status === 'SCHEDULED'
        ? []
        : checks
            .filter(({ step }) => status === 'COMPLETED' || (step as string) !== 'SIGN_OUT')
            .map((check) => ({ ...check, surgeryId, doneById: pick(nurseIds), doneAt: enteredAt! })),
    ),
  );
  await add2(
    db.surgery,
    Array.from({ length: Math.min(rested.length, 6 * size.theatres) }, (_, index) => ({
      ...operation(index % procedures.length),
      patientId: takeFit(index % procedures.length, queue).id,
      urgency: index % 6 === 0 ? ('URGENT' as const) : ('PLANNED' as const),
      wantedBy: new Date(addDays(today, 1 + Math.floor(random() * 8))),
      createdAt: at(now - (index + 1) * 5 * hour),
    })),
  );

  // Emergency: what is over, and who is here now.
  const cases = Array.from({ length: Math.round(size.past * 6 * size.wards) }, () => {
    const signs = signsNow(random() ** 3);
    const level = adviseLevel(signs);
    const arrivedAt = now - (0.3 + random() * size.past) * day;
    const seenAt = arrivedAt + Math.max(1, around([0, 2, 9, 26, 50, 80][level], 8)) * 60_000;
    const patient = pick(people);
    return {
      patientId: patient.id,
      knownAs: patient.fullName,
      complaint: pick(complaints),
      status: 'CLOSED' as const,
      level,
      advised: level,
      arrivedAt: at(arrivedAt),
      triagedAt: at(arrivedAt + 60_000),
      triagedById: pick(nurseIds),
      doctorId: pick(doctorIds),
      seenAt: at(seenAt),
      closedAt: at(seenAt + 2 * hour),
      outcome: 'HOME' as const,
      createdById: desk.id,
    };
  });
  await add2(db.emergencyCase, cases);
  const here = Array.from({ length: 9 * size.wards }, (_, index) => {
    const signs = signsNow([0, 0.15, 0.3, 0.5, 0.8, 1][index % 6]);
    const patient =
      index % 5 === 4 ? null : pick(rested.slice(6 * size.theatres).length ? rested.slice(6 * size.theatres) : people);
    const isNew = index % 4 === 3;
    const level = adviseLevel(signs);
    const row = {
      patientId: patient?.id,
      knownAs: patient?.fullName ?? 'رجل، حوالي ٤٠ سنة',
      complaint: complaints[index % complaints.length],
      arrivedAt: at(now - (4 + index * 9) * 60_000),
      createdById: desk.id,
    };
    return {
      signs,
      row: isNew
        ? { ...row, status: 'ARRIVED' as const }
        : {
            ...row,
            status: 'WAITING' as const,
            level,
            advised: level,
            triagedAt: at(now - (2 + index * 9) * 60_000),
            triagedById: nurseIds[0],
          },
    };
  });
  const caseIds = await add(
    db.emergencyCase,
    here.map(({ row }) => row),
  );
  await add2(
    db.vitalSign,
    here.flatMap(({ signs, row }, index) =>
      row.status === 'WAITING'
        ? [{ ...signs, emergencyId: caseIds[index], score: scoreOf(signs).score, takenById: nurseIds[0] }]
        : [],
    ),
  );

  // Tests: a past to compare with, and work for the laboratory today.
  await db.testType.createMany({ data: tests, skipDuplicates: true });
  const types = await db.testType.findMany({ where: { nameEn: { in: tests.map(({ nameEn }) => nameEn) } } });
  const orderFor = (
    stay: Stay,
    admissionId: number | null,
    ago: number,
    isDone: boolean,
  ): Prisma.TestOrderCreateManyInput => {
    const type = pick(types);
    const orderedAt = at(now - ago);
    const row = {
      patientId: stay.patient.id,
      admissionId,
      testTypeId: type.id,
      price: type.price,
      orderedById: doctorFor.get(stay)!,
      orderedAt,
      isUrgent: random() < 0.2,
    };
    if (!isDone) return row;
    const [low, high] = [Number(type.low), Number(type.high)];
    const value =
      type.kind === 'LAB' ? Math.round(100 * Math.max(0.1, around((low + high) / 2, (high - low) / 2.2))) / 100 : null;
    const limits = {
      low,
      high,
      criticalLow: type.criticalLow && Number(type.criticalLow),
      criticalHigh: type.criticalHigh && Number(type.criticalHigh),
    };
    const doneAt = at(now - ago + hour);
    const isRead = ago > 6 * hour;
    return {
      ...row,
      status: 'DONE',
      takenAt: orderedAt,
      doneAt,
      doneById: labId,
      value,
      report: value === null ? 'لا يوجد ما يلفت النظر' : null,
      flag: value === null ? null : flagOf(value, limits),
      ...(isRead && { readAt: at(doneAt.getTime() + hour), readById: row.orderedById }),
    };
  };
  await add2(db.testOrder, [
    ...stays.flatMap((stay, index) =>
      isOver(stay) ? [orderFor(stay, admissionIds[index], now - stay.from, true)] : [],
    ),
    ...inside.flatMap(({ stay, admissionId }, index) => [
      orderFor(stay, admissionId, 9 * hour, true),
      orderFor(stay, admissionId, 3 * hour, index % 2 === 0),
    ]),
  ]);

  // Bills of the last stays, some with an insurer behind them.
  const insurerIds = await add(
    db.insurer,
    ['شركة تأمين تجريبية أ', 'شركة تأمين تجريبية ب'].map((name) => ({ name })),
  );
  const billed = stays
    .map((stay, index) => ({ stay, admissionId: admissionIds[index] }))
    .filter(({ stay }) => isOver(stay))
    .slice(-40 * size.wards);
  const billRows = billed.map(({ stay, admissionId }) => {
    const nights = Math.max(
      1,
      Math.round(
        (dayBounds(localDay(new Date(stay.to), timezone), timezone).from.getTime() -
          dayBounds(localDay(new Date(stay.from), timezone), timezone).from.getTime()) /
          day,
      ),
    );
    return {
      nights,
      total: nights * stay.bed.nightPrice,
      bill: {
        patientId: stay.patient.id,
        admissionId,
        status: 'ISSUED' as const,
        issuedAt: at(stay.to),
        createdAt: at(stay.to),
        createdById: desk.id,
      },
    };
  });
  const insured = billRows.filter((_, index) => index % 3 === 0);
  const policyIds = await add(
    db.policy,
    insured.map(({ bill }, index) => ({
      patientId: bill.patientId,
      insurerId: insurerIds[index % 2],
      memberNumber: `M-${10_000 + index}`,
      percent: 80,
      billLimit: 20_000,
      endsOn: new Date(addDays(today, 200)),
    })),
  );
  const policyOf = new Map(insured.map(({ bill }, index) => [bill, policyIds[index]]));
  const shares = billRows.map(({ bill, total }) => (policyOf.has(bill) ? Math.min(20_000, total * 0.8) : 0));
  const billIds = await add(
    db.bill,
    billRows.map(({ bill, total }, index) => ({
      ...bill,
      total,
      insurerShare: shares[index],
      policyId: policyOf.get(bill) ?? null,
      claim: shares[index] ? ('SENT' as const) : ('NONE' as const),
    })),
  );
  const stayOf = new Map(
    (
      await db.bedStay.findMany({
        where: { admissionId: { in: billed.map(({ admissionId }) => admissionId) } },
        select: { id: true, admissionId: true },
      })
    ).map(({ id, admissionId }) => [admissionId, id]),
  );
  await add2(
    db.billLine,
    billRows.map(({ nights }, index) => ({
      billId: billIds[index],
      kind: 'BED' as const,
      title: `سرير ${billed[index].stay.bed.name}`,
      quantity: nights,
      price: billed[index].stay.bed.nightPrice,
      source: `stay:${stayOf.get(billed[index].admissionId)}`,
    })),
  );
  await add2(
    db.payment,
    billRows.flatMap(({ total, bill }, index) => {
      const amount = total - shares[index];
      return index % 5 && amount > 0
        ? [
            {
              billId: billIds[index],
              amount,
              method: pick(['CASH', 'CARD'] as const),
              requestKey: randomUUID(),
              takenById: desk.id,
              paidAt: bill.issuedAt,
            },
          ]
        : [];
    }),
  );
}

const ward = ({ ward: { days } }: { ward: { days: number } }) => days;
/** Many rows whose numbers nobody needs. */
async function add2<T extends object>(
  table: { createMany(q: { data: T[] }): Promise<unknown> },
  rows: T[],
): Promise<void> {
  for (let from = 0; from < rows.length; from += 1000) await table.createMany({ data: rows.slice(from, from + 1000) });
}
