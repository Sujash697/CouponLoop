import { describe, expect, it } from 'vitest';
import { formatAdminDate, hasRejectionReason, isWhitespaceOnly } from './validation';

describe('Phase 7 validation helpers', () => {
  it('rejects empty and whitespace-only text', () => {
    expect(isWhitespaceOnly('')).toBe(true);
    expect(isWhitespaceOnly('   \n  ')).toBe(true);
    expect(isWhitespaceOnly('Afora hoodie')).toBe(false);
  });

  it('allows normal spaces between words', () => {
    expect(isWhitespaceOnly('Valid for  all  users')).toBe(false);
  });

  it('requires a meaningful rejection reason', () => {
    expect(hasRejectionReason('')).toBe(false);
    expect(hasRejectionReason('   ')).toBe(false);
    expect(hasRejectionReason('Details are incomplete')).toBe(true);
  });

  it('formats dates and no-expiry values', () => {
    expect(formatAdminDate('2027-03-01')).toBe('1 Mar 2027');
    expect(formatAdminDate(null, true)).toBe('No expiry');
  });
});
