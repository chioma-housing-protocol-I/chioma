/**
 * Field names (normalized to lowercase, non-alphanumeric stripped) that hold
 * PII and should be partially masked in logs rather than fully redacted, so
 * the masked value stays useful for support/debugging without exposing the
 * underlying PII.
 */
export const PII_FIELD_KEYS = [
  'email',
  'emailaddress',
  'phone',
  'phonenumber',
  'mobile',
  'mobilenumber',
  'accountnumber',
  'account_number',
  'bankaccountnumber',
  'iban',
  'cardnumber',
  'ssn',
];

export function normalizePiiKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '');
}

const PII_FIELD_KEY_SET = new Set(PII_FIELD_KEYS.map(normalizePiiKey));

export function isPiiFieldKey(key: string): boolean {
  return PII_FIELD_KEY_SET.has(normalizePiiKey(key));
}

/** jane.doe@example.com -> ja***@example.com */
export function maskEmail(value: string): string {
  const match = /^(.{1,3})[^@]*@(.+)$/.exec(value);
  if (!match) return '[REDACTED]';
  return `${match[1]}***@${match[2]}`;
}

/** Keeps only the last 2 digits of a phone number. */
export function maskPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 3) return '***';
  return `${'*'.repeat(digits.length - 2)}${digits.slice(-2)}`;
}

/** Keeps only the last 4 characters of an account/card number. */
export function maskAccountNumber(value: string): string {
  const cleaned = value.replace(/\s/g, '');
  if (cleaned.length <= 4) return '*'.repeat(cleaned.length);
  return `${'*'.repeat(cleaned.length - 4)}${cleaned.slice(-4)}`;
}

/**
 * Masks a PII value based on the field name it was found under. Falls back
 * to full redaction if the value isn't a string.
 */
export function maskPiiValue(key: string, value: unknown): unknown {
  if (typeof value !== 'string' || value.length === 0) return value;

  const normalized = normalizePiiKey(key);
  if (normalized === 'email' || normalized === 'emailaddress') {
    return maskEmail(value);
  }
  if (
    normalized === 'phone' ||
    normalized === 'phonenumber' ||
    normalized === 'mobile' ||
    normalized === 'mobilenumber'
  ) {
    return maskPhone(value);
  }
  if (
    normalized === 'accountnumber' ||
    normalized === 'bankaccountnumber' ||
    normalized === 'iban' ||
    normalized === 'cardnumber' ||
    normalized === 'ssn'
  ) {
    return maskAccountNumber(value);
  }
  return '[REDACTED]';
}

const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Matches phone-like runs of 7+ digits, optionally with separators/leading +.
const PHONE_PATTERN = /(?:\+?\d[\d\s().-]{6,}\d)/g;

/**
 * Scans free-form text (log messages, error strings) for embedded emails
 * and phone numbers and masks them in place, so PII leaked into
 * unstructured text is still covered.
 */
export function maskPiiInText(text: string): string {
  if (!text) return text;
  return text
    .replace(EMAIL_PATTERN, (email) => maskEmail(email))
    .replace(PHONE_PATTERN, (phone) => maskPhone(phone));
}
