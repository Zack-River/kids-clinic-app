const digits = '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹';
const letters: Record<string, string> = { أ: 'ا', إ: 'ا', آ: 'ا', ٱ: 'ا', ى: 'ي', ئ: 'ي', ؤ: 'و', ة: 'ه' };

export const latinDigits = (text: string): string =>
  text.replace(/[٠-٩۰-۹]/g, (digit) => String(digits.indexOf(digit) % 10));

/** Makes names match however they were typed: marks, hamzas, taa marbuta, digits and case. */
export function searchable(text: string): string {
  return latinDigits(text)
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670]/g, '')
    .replace(/[أإآٱىئؤة]/g, (letter) => letters[letter])
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** 010 1234 5678, 00201012345678 and +201012345678 are one phone. Null when it is not a phone. */
export function phone(text: string, country: string): string | null {
  const typed = latinDigits(text).replace(/[^\d+]/g, '');
  const full = typed.startsWith('+')
    ? typed
    : typed.startsWith('00')
      ? `+${typed.slice(2)}`
      : typed.startsWith('0')
        ? `+${country}${typed.slice(1)}`
        : `+${typed}`;
  return /^\+\d{8,15}$/.test(full) ? full : null;
}
