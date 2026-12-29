import { useRead } from './api.ts';

/** Anything that an owner names in both languages. */
export interface Named {
  id: number;
  nameAr: string;
  nameEn: string;
}
export interface Department extends Named {
  kind: 'CLINIC' | 'WARD' | 'EMERGENCY' | 'THEATRE' | 'LAB' | 'OFFICE';
  location: string | null;
  isActive: boolean;
}
export interface Service extends Named {
  departmentId: number | null;
  price: string;
  minutes: number;
  isActive: boolean;
}
export interface Room {
  id: number;
  departmentId: number;
  name: string;
  kind: string;
  guests: string;
  nightPrice: string;
  isActive: boolean;
  beds: { id: number; label: string; state: string }[];
}
export interface Theatre {
  id: number;
  departmentId: number;
  name: string;
  openMinute: number;
  closeMinute: number;
  turnoverMinutes: number;
  isActive: boolean;
}
export interface Equipment extends Named {
  count: number;
}
export interface Procedure extends Named {
  departmentId: number;
  minutes: number;
  price: string;
  hasSide: boolean;
  isActive: boolean;
  equipment: { equipment: Named }[];
}
export interface TestType extends Named {
  kind: 'LAB' | 'IMAGING';
  unit: string | null;
  low: string | null;
  high: string | null;
  criticalLow: string | null;
  criticalHigh: string | null;
  price: string;
  isActive: boolean;
}
export interface Disease extends Named {
  spread: 'CONTACT' | 'DROPLET' | 'AIR';
  hiddenDays: number;
  watchDays: number;
  surfaceDays: number;
  isActive: boolean;
}
export interface Insurer {
  id: number;
  name: string;
  phone: string | null;
  isActive: boolean;
}

export interface Lists {
  departments: Department;
  services: Service;
  rooms: Room;
  theatres: Theatre;
  equipment: Equipment;
  procedures: Procedure;
  tests: TestType;
  diseases: Disease;
  insurers: Insurer;
}

/** One of the lists that the owner keeps. */
export const useList = <L extends keyof Lists>(list: L, isWanted = true) =>
  useRead<Lists[L][]>(isWanted ? `/lists/${list}` : null);
