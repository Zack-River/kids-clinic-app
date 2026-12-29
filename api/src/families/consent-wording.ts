const REMINDERS = {
  en: 'I agree to receive messages about visits and vaccine dates. I can stop them at any time.',
  ar: 'أوافق على استلام رسائل بمواعيد الزيارات والتطعيمات، ويمكنني إيقافها في أي وقت.',
};
const forChildren = {
  version: '2026-12',
  CARE_RECORD: {
    en: 'I agree that the clinic keeps a medical record of my child, used only for care and seen only by clinic staff who need it.',
    ar: 'أوافق على أن تحتفظ العيادة بسجل طبي لطفلي، يُستخدم للرعاية فقط ولا يراه إلا العاملون الذين يحتاجون إليه.',
  },
  REMINDERS,
};
const forEveryone: typeof forChildren = {
  version: '2026-12-all',
  CARE_RECORD: {
    en: 'I agree that a medical record is kept for me, or for the person I speak for. It is used only for care and seen only by staff who need it.',
    ar: 'أوافق على الاحتفاظ بسجل طبي لي أو لمن أنوب عنه، يُستخدم للرعاية فقط ولا يراه إلا العاملون الذين يحتاجون إليه.',
  },
  REMINDERS,
};

/** What a guardian or patient agrees to. Change the version whenever a word changes. A lawyer must approve it before real use. */
export const wordingFor = (patients: 'CHILDREN' | 'EVERYONE') => (patients === 'CHILDREN' ? forChildren : forEveryone);
