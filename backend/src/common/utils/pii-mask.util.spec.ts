import {
  maskEmail,
  maskPhone,
  maskAccountNumber,
  maskPiiValue,
  maskPiiInText,
  isPiiFieldKey,
} from './pii-mask.util';

describe('pii-mask.util', () => {
  describe('maskEmail', () => {
    it('masks the local part and keeps the domain', () => {
      expect(maskEmail('test@example.com')).toBe('tes***@example.com');
    });

    it('falls back to full redaction for non-email strings', () => {
      expect(maskEmail('not-an-email')).toBe('[REDACTED]');
    });
  });

  describe('maskPhone', () => {
    it('keeps only the last 2 digits', () => {
      expect(maskPhone('+1 555-123-4567')).toBe('*********67');
    });

    it('fully masks very short values', () => {
      expect(maskPhone('12')).toBe('***');
    });
  });

  describe('maskAccountNumber', () => {
    it('keeps only the last 4 characters', () => {
      expect(maskAccountNumber('1234567890123456')).toBe(
        '************3456',
      );
    });

    it('fully masks values at or under 4 characters', () => {
      expect(maskAccountNumber('1234')).toBe('****');
    });
  });

  describe('maskPiiValue', () => {
    it('dispatches by field name', () => {
      expect(maskPiiValue('email', 'jane@acme.com')).toBe('jan***@acme.com');
      expect(maskPiiValue('phoneNumber', '555-123-4567')).toBe('*********67');
      expect(maskPiiValue('accountNumber', '1234567890')).toBe(
        '******7890',
      );
    });

    it('passes through non-string values untouched', () => {
      expect(maskPiiValue('email', null)).toBeNull();
      expect(maskPiiValue('email', 42)).toBe(42);
    });
  });

  describe('maskPiiInText', () => {
    it('masks emails and phone numbers embedded in free text', () => {
      const text =
        'Failed to notify jane.doe@example.com at +1 555-987-6543';
      const masked = maskPiiInText(text);
      expect(masked).not.toContain('jane.doe@example.com');
      expect(masked).not.toContain('555-987-6543');
      expect(masked).toContain('@example.com');
    });

    it('leaves text without PII unchanged', () => {
      expect(maskPiiInText('no sensitive data here')).toBe(
        'no sensitive data here',
      );
    });
  });

  describe('isPiiFieldKey', () => {
    it('recognizes known PII field names regardless of case/separators', () => {
      expect(isPiiFieldKey('email')).toBe(true);
      expect(isPiiFieldKey('Phone_Number')).toBe(true);
      expect(isPiiFieldKey('account-number')).toBe(true);
      expect(isPiiFieldKey('name')).toBe(false);
    });
  });
});
