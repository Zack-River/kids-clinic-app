import type { Named } from './lists.ts';

export type Role = 'OWNER' | 'MANAGER' | 'DOCTOR' | 'NURSE' | 'RECEPTION';
export type VisitStatus =
  'REQUESTED' | 'SCHEDULED' | 'CHECKED_IN' | 'WITH_DOCTOR' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export type Permission =
  | 'family.read'
  | 'family.write'
  | 'visit.read'
  | 'visit.write'
  | 'visit.call'
  | 'money.take'
  | 'message.read'
  | 'vaccine.read'
  | 'vaccine.give'
  | 'staff.manage'
  | 'settings.manage'
  | 'audit.read'
  | 'report.read'
  | 'ledger.write'
  | 'stock.write'
  | 'catalogue.write'
  | 'measure'
  | 'allergy'
  | 'file.medical'
  | 'medical'
  | 'rules.approve'
  | 'bed.read'
  | 'admit'
  | 'ward'
  | 'discharge'
  | 'surgery.read'
  | 'surgery.plan'
  | 'surgery.team'
  | 'er.arrive'
  | 'er.care'
  | 'test.order'
  | 'test.read'
  | 'test.result'
  | 'bill.write';

/** The parts that an owner can turn on and off. */
export type Module = 'vaccines' | 'growth' | 'games' | 'beds' | 'surgery' | 'emergency' | 'tests' | 'bills';

export interface Me {
  id: number;
  name: string;
  title: string | null;
  username: string;
  role: Role;
  isPractitioner: boolean;
  mustChangePassword: boolean;
  hasTwoStep: boolean;
  can: Permission[];
}

export interface Clinic {
  name: string;
  address: string;
  phone: string;
  printFooter: string;
  bookingDays: number;
  bookingOpen: boolean;
  notice: string;
  size: 'CLINIC' | 'CENTRE' | 'HOSPITAL';
  patients: 'CHILDREN' | 'EVERYONE';
  modules: Module[];
  colour: string;
  timezone: string;
}
/** When a patient will probably be called: eight of ten times between `from` and `to`. */
export interface Turn {
  from: string;
  likely: string;
  to: string;
}
export interface Person {
  id: number;
  name: string;
  title: string | null;
  department?: Named | null;
}
export interface PatientLine {
  id: number;
  fullName: string;
  birthDate: string;
  sex: 'MALE' | 'FEMALE';
  archivedAt?: string | null;
  primaryGuardian?: { relationship: string; guardian: { id: number; fullName: string; phone: string | null } } | null;
}
export interface Guardian {
  id: number;
  fullName: string;
  phone: string | null;
  secondPhone: string | null;
  address: string | null;
  version: number;
  relationship: string;
  canConsent: boolean;
  primary: boolean;
}
export interface Patient extends PatientLine {
  bloodType: string | null;
  version: number;
  guardians: Guardian[];
  health?: { chronicConditions: string | null; currentMedicines: string | null; allergiesReviewedAt: string | null };
}
export interface Visit {
  id: number;
  type: string;
  status: VisitStatus;
  isWalkIn: boolean;
  startsAt: string;
  endsAt: string;
  note: string | null;
  queueNumber: number | null;
  checkedInAt: string | null;
  calledAt: string | null;
  cancelReason: string | null;
  version: number;
  patient: PatientLine;
  doctor: Person;
  department: Named | null;
  service: Named | null;
  measurement: { id: number } | null;
}
export interface Measurement {
  id?: number;
  weightKg: string | null;
  heightCm: string | null;
  headCm: string | null;
  temperatureC: string | null;
  version: number;
  takenBy?: { name: string };
}
export interface Consultation {
  id: number;
  symptoms: string | null;
  examination: string | null;
  plan: string | null;
  followUpOn: string | null;
  signedAt: string | null;
  version: number;
  doctor: Person;
  diagnoses: { position: number; label: string; icdCode: string | null }[];
  addenda: { id: number; note: string; createdAt: string; author: { name: string } }[];
  visit?: { id: number; startsAt: string; type: string };
}
export interface Medicine {
  id: number;
  name: string;
  form: string;
  route: string;
  strengthLabel: string;
  isActive: boolean;
  ingredients: { strengthMg: string; ingredient: { id: number; name: string; isAntibiotic: boolean } }[];
}
export interface Finding {
  item: number;
  level: 'stop' | 'warn' | 'note';
  code: string;
  ingredient?: string;
  value?: number;
  limit?: number;
  other?: string;
  until?: string;
  risk?: { ar: string; en: string };
  source?: string;
}
export interface Prescription {
  id: number;
  verifyCode: string;
  weightKg: string | null;
  note: string | null;
  createdAt: string;
  dispensedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  version: number;
  doctor: Person & { licenseNumber: string | null };
  items: {
    id: number;
    medicineName: string;
    doseText: string;
    timesPerDay: number;
    durationDays: number;
    instructions: string | null;
    antibioticReason: string | null;
    overrideReason: string | null;
  }[];
}
export interface GivenDose {
  id: number;
  vaccine: { name: string };
  doseNumber: number | null;
  givenOn: string;
  givenElsewhere: boolean;
  batch: { batchNumber: string } | null;
  givenBy: { name: string } | null;
  voidedAt: string | null;
  voidReason: string | null;
  version: number;
}
export interface DueDose {
  scheduleId: number;
  vaccineId: number;
  vaccine: string;
  doseNumber: number;
  dueOn: string;
  state: 'late' | 'due' | 'later';
}
export interface StockLine {
  id: number;
  name: string;
  usable: number;
  low: boolean;
  batches: {
    id: number;
    batchNumber: string;
    expiresOn: string;
    left: number;
    state: 'good' | 'expiring' | 'expired';
  }[];
}
export interface Payment {
  id: number;
  amount: number;
  method: string;
  note: string | null;
  paidAt: string;
  reversesId: number | null;
  refunded: boolean;
  takenBy: { name: string };
}
export interface Balance {
  fee: number;
  paid: number;
  left: number;
  version: number;
  payments: Payment[];
}
export interface GrowthChart {
  indicator: string;
  points: {
    visitId: number;
    on: string;
    ageDays: number;
    value: number;
    z: number | null;
    percentile: number | null;
  }[];
  curves: { ageDays: number; p3: number; p15: number; p50: number; p85: number; p97: number }[];
}
