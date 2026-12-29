import type { ClinicSettings } from '../settings/settings.service.js';

export type Template = 'visit_tomorrow' | 'vaccine_due';

/** Anyone may see a phone screen, so no name, vaccine or illness is ever written here. */
export function wording(template: string, at: Date, clinic: ClinicSettings, zone: string): string {
  const show = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('ar-EG', { ...options, timeZone: zone }).format(at);
  const day = show({ weekday: 'long', day: 'numeric', month: 'long' });
  const call = clinic.clinic_phone ? ` على ${clinic.clinic_phone}` : '';
  if (template === 'vaccine_due') {
    const whose = clinic.patients === 'CHILDREN' ? ' لطفلكم' : '';
    return `${clinic.clinic_name}: نذكركم بموعد زيارة${whose} حول ${day}. للحجز اتصلوا بنا${call}.`;
  }
  return `${clinic.clinic_name}: نذكركم بموعدكم ${day} الساعة ${show({ hour: 'numeric', minute: '2-digit' })}. للتغيير أو الإلغاء اتصلوا بنا${call}.`;
}
