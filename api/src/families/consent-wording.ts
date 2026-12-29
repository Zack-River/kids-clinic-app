/** What a guardian agrees to. Change the version whenever a word changes. A lawyer must approve it before real use. */
export const consentWording = {
  version: '2026-12',
  CARE_RECORD: {
    en: 'I agree that the clinic keeps a medical record of my child, used only for care and seen only by clinic staff who need it.',
    ar: 'أوافق على أن تحتفظ العيادة بسجل طبي لطفلي، يُستخدم للرعاية فقط ولا يراه إلا العاملون الذين يحتاجون إليه.',
  },
  REMINDERS: {
    en: 'I agree to receive messages about visits and vaccine dates. I can stop them at any time.',
    ar: 'أوافق على استلام رسائل بمواعيد الزيارات والتطعيمات، ويمكنني إيقافها في أي وقت.',
  },
} as const;
