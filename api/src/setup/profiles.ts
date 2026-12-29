import type { DepartmentKind, FieldKind, FormPlace } from '../generated/prisma/enums.js';
import type { Module } from '../settings/shape.js';

type Name = [ar: string, en: string];

export interface FieldPlan {
  place: FormPlace;
  name: Name;
  kind: FieldKind;
  unit?: string;
  range?: [number, number];
  options?: Name[];
  /** Asked only in this department. */
  in?: string;
  isMedical?: boolean;
}
export interface DepartmentPlan {
  name: Name;
  kind: DepartmentKind;
  services?: [...Name, minutes: number][];
}
export interface Profile {
  name: Name;
  size: 'CLINIC' | 'CENTRE' | 'HOSPITAL';
  patients: 'CHILDREN' | 'EVERYONE';
  modules: Module[];
  colour: string;
  departments: DepartmentPlan[];
  fields: FieldPlan[];
}

const visit = (ar: string, en: string, minutes: number): [string, string, number] => [ar, en, minutes];
const checks = [visit('كشف', 'First visit', 20), visit('استشارة', 'Follow-up', 15)];
const yesNo = (place: FormPlace, ar: string, en: string, inside?: string): FieldPlan => ({
  place,
  name: [ar, en],
  kind: 'YES_NO',
  in: inside,
});

const children: DepartmentPlan = { name: ['الأطفال', 'Children'], kind: 'CLINIC', services: checks };
const general: DepartmentPlan = {
  name: ['الباطنة', 'Internal medicine'],
  kind: 'CLINIC',
  services: [...checks, visit('متابعة مرض مزمن', 'Long-term illness review', 25)],
};
const dental: DepartmentPlan = {
  name: ['الأسنان', 'Dentistry'],
  kind: 'CLINIC',
  services: [
    visit('كشف أسنان', 'Dental check', 20),
    visit('حشو', 'Filling', 40),
    visit('علاج عصب', 'Root canal', 60),
    visit('خلع', 'Extraction', 30),
    visit('تنظيف', 'Cleaning', 30),
  ],
};
const skin: DepartmentPlan = {
  name: ['الجلدية', 'Dermatology'],
  kind: 'CLINIC',
  services: [...checks, visit('جلسة ليزر', 'Laser session', 45)],
};
const eyes: DepartmentPlan = {
  name: ['العيون', 'Eye clinic'],
  kind: 'CLINIC',
  services: [...checks, visit('قياس نظر', 'Eye test', 20)],
};
const women: DepartmentPlan = {
  name: ['النساء والتوليد', 'Women’s health'],
  kind: 'CLINIC',
  services: [...checks, visit('متابعة حمل', 'Pregnancy check', 25), visit('سونار', 'Ultrasound', 20)],
};
const heart: DepartmentPlan = {
  name: ['القلب', 'Cardiology'],
  kind: 'CLINIC',
  services: [...checks, visit('رسم قلب', 'ECG', 15), visit('إيكو', 'Echo', 30)],
};
const bones: DepartmentPlan = {
  name: ['العظام', 'Orthopaedics'],
  kind: 'CLINIC',
  services: [...checks, visit('تغيير جبس', 'Cast change', 20)],
};
const physio: DepartmentPlan = {
  name: ['العلاج الطبيعي', 'Physiotherapy'],
  kind: 'CLINIC',
  services: [visit('تقييم', 'Assessment', 45), visit('جلسة', 'Session', 40)],
};
const mind: DepartmentPlan = {
  name: ['الصحة النفسية', 'Mental health'],
  kind: 'CLINIC',
  services: [visit('جلسة أولى', 'First session', 60), visit('جلسة متابعة', 'Next session', 45)],
};

const adultFields: FieldPlan[] = [
  { place: 'PATIENT', name: ['المهنة', 'Occupation'], kind: 'TEXT', isMedical: false },
  yesNo('PATIENT', 'مدخن', 'Smoker'),
  yesNo('PATIENT', 'مريض سكر', 'Has diabetes'),
  yesNo('PATIENT', 'مريض ضغط', 'Has high blood pressure'),
];
const dentalFields: FieldPlan[] = [
  { place: 'VISIT', name: ['رقم السن', 'Tooth number'], kind: 'NUMBER', range: [11, 85], in: 'Dentistry' },
  {
    place: 'VISIT',
    name: ['حالة السن', 'Tooth condition'],
    kind: 'CHOICES',
    in: 'Dentistry',
    options: [
      ['تسوس', 'Decay'],
      ['كسر', 'Broken'],
      ['التهاب عصب', 'Inflamed nerve'],
      ['مفقود', 'Missing'],
    ],
  },
];
const eyeFields: FieldPlan[] = [
  {
    place: 'VISIT',
    name: ['ضغط العين اليمنى', 'Right eye pressure'],
    kind: 'NUMBER',
    unit: 'mmHg',
    range: [0, 80],
    in: 'Eye clinic',
  },
  {
    place: 'VISIT',
    name: ['ضغط العين اليسرى', 'Left eye pressure'],
    kind: 'NUMBER',
    unit: 'mmHg',
    range: [0, 80],
    in: 'Eye clinic',
  },
  { place: 'VISIT', name: ['حدة النظر', 'Sharpness of sight'], kind: 'TEXT', in: 'Eye clinic' },
];
const womenFields: FieldPlan[] = [
  { place: 'VISIT', name: ['أول يوم في آخر دورة', 'First day of the last period'], kind: 'DATE', in: 'Women’s health' },
  { place: 'VISIT', name: ['أسبوع الحمل', 'Week of pregnancy'], kind: 'NUMBER', range: [1, 44], in: 'Women’s health' },
  {
    place: 'PATIENT',
    name: ['عدد مرات الحمل', 'Number of pregnancies'],
    kind: 'NUMBER',
    range: [0, 25],
    in: 'Women’s health',
  },
];
const skinFields: FieldPlan[] = [
  { place: 'VISIT', name: ['مكان الإصابة', 'Place on the body'], kind: 'TEXT', in: 'Dermatology' },
  {
    place: 'PATIENT',
    name: ['نوع البشرة', 'Skin type'],
    kind: 'CHOICE',
    in: 'Dermatology',
    options: [
      ['جافة', 'Dry'],
      ['دهنية', 'Oily'],
      ['مختلطة', 'Mixed'],
      ['حساسة', 'Sensitive'],
    ],
  },
];
const heartFields: FieldPlan[] = [
  {
    place: 'VISIT',
    name: ['الضغط الانقباضي', 'Upper blood pressure'],
    kind: 'NUMBER',
    unit: 'mmHg',
    range: [50, 300],
    in: 'Cardiology',
  },
  {
    place: 'VISIT',
    name: ['الضغط الانبساطي', 'Lower blood pressure'],
    kind: 'NUMBER',
    unit: 'mmHg',
    range: [20, 200],
    in: 'Cardiology',
  },
  { place: 'VISIT', name: ['قراءة رسم القلب', 'ECG reading'], kind: 'LONG_TEXT', in: 'Cardiology' },
];
const boneFields: FieldPlan[] = [
  { place: 'VISIT', name: ['درجة الألم', 'Pain from 0 to 10'], kind: 'NUMBER', range: [0, 10], in: 'Orthopaedics' },
  { place: 'VISIT', name: ['المفصل', 'Joint'], kind: 'TEXT', in: 'Orthopaedics' },
];
const stayFields: FieldPlan[] = [
  {
    place: 'ADMISSION',
    name: ['نظام الأكل', 'Diet'],
    kind: 'CHOICE',
    options: [
      ['عادي', 'Normal'],
      ['سكر', 'Diabetic'],
      ['قليل الملح', 'Low salt'],
      ['صائم', 'Nothing by mouth'],
    ],
  },
  { place: 'ADMISSION', name: ['مرافق', 'Companion'], kind: 'TEXT', isMedical: false },
  yesNo('ADMISSION', 'معرض للسقوط', 'May fall'),
  {
    place: 'SURGERY',
    name: ['نوع التخدير', 'Kind of anaesthesia'],
    kind: 'CHOICE',
    options: [
      ['كلي', 'General'],
      ['نصفي', 'Spinal'],
      ['موضعي', 'Local'],
    ],
  },
  yesNo('SURGERY', 'الدم محجوز', 'Blood is reserved'),
];

const allClinics = [general, children, women, bones, heart, eyes, dental, skin, physio, mind];
const allFields = [
  ...adultFields,
  ...dentalFields,
  ...eyeFields,
  ...womenFields,
  ...skinFields,
  ...heartFields,
  ...boneFields,
];
const one = (
  name: Name,
  colour: string,
  department: DepartmentPlan,
  fields: FieldPlan[] = [],
  modules: Module[] = ['tests'],
): Profile => ({
  name,
  size: 'CLINIC',
  patients: 'EVERYONE',
  modules,
  colour,
  departments: [department],
  fields: [...adultFields, ...fields],
});

/** A start for each kind of place. Everything in it can be changed afterwards. */
export const profiles: Record<string, Profile> = {
  children: {
    name: ['عيادة أطفال', 'Children’s clinic'],
    size: 'CLINIC',
    patients: 'CHILDREN',
    modules: ['vaccines', 'growth', 'games'],
    colour: 'teal',
    departments: [children],
    fields: [],
  },
  general: one(['عيادة باطنة أو أسرة', 'General or family clinic'], 'blue', general),
  dental: one(['عيادة أسنان', 'Dental clinic'], 'blue', dental, dentalFields, []),
  skin: one(['عيادة جلدية', 'Skin clinic'], 'plum', skin, skinFields),
  eyes: one(['عيادة عيون', 'Eye clinic'], 'blue', eyes, eyeFields, ['surgery']),
  women: one(['عيادة نساء وتوليد', 'Women’s clinic'], 'violet', women, womenFields),
  heart: one(['عيادة قلب', 'Heart clinic'], 'plum', heart, heartFields),
  bones: one(['عيادة عظام', 'Bone clinic'], 'slate', bones, boneFields),
  physio: one(['مركز علاج طبيعي', 'Physiotherapy centre'], 'forest', physio, [], []),
  mind: one(['عيادة نفسية', 'Mental health clinic'], 'violet', mind, [], []),
  centre: {
    name: ['مركز متعدد التخصصات', 'Centre with many specialities'],
    size: 'CENTRE',
    patients: 'EVERYONE',
    modules: ['vaccines', 'growth', 'games', 'tests', 'bills'],
    colour: 'blue',
    departments: [...allClinics, { name: ['المعمل', 'Laboratory'], kind: 'LAB' }],
    fields: allFields,
  },
  hospital: {
    name: ['مستشفى', 'Hospital'],
    size: 'HOSPITAL',
    patients: 'EVERYONE',
    modules: ['vaccines', 'growth', 'games', 'beds', 'surgery', 'emergency', 'tests', 'bills'],
    colour: 'blue',
    departments: [
      ...allClinics,
      { name: ['قسم الباطنة الداخلي', 'Medical ward'], kind: 'WARD' },
      { name: ['قسم الجراحة الداخلي', 'Surgical ward'], kind: 'WARD' },
      { name: ['قسم الأطفال الداخلي', 'Children’s ward'], kind: 'WARD' },
      { name: ['العناية المركزة', 'Intensive care'], kind: 'WARD' },
      { name: ['الطوارئ', 'Emergency'], kind: 'EMERGENCY' },
      { name: ['العمليات', 'Operating theatres'], kind: 'THEATRE' },
      { name: ['المعمل', 'Laboratory'], kind: 'LAB' },
      { name: ['الأشعة', 'Imaging'], kind: 'LAB' },
    ],
    fields: [...allFields, ...stayFields],
  },
};
