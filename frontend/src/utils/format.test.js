import { describe, it, expect } from 'vitest';
import { formatAmd, formatDate, formatTime, formatLongDate, formatMonth, cx } from './format';

describe('format', () => {
  it('formats AMD with space grouping like Figma', () => {
    expect(formatAmd(18000)).toBe('18 000 ֏');
    expect(formatAmd(1234567)).toBe('1 234 567 ֏');
    expect(formatAmd(null)).toBe('0 ֏');
  });
  it('uses Yerevan time for dates and times', () => {
    expect(formatDate('2026-12-17T21:30:00Z')).toBe('18.12.2026'); // 01:30 next day in UTC+4
    expect(formatTime('2026-12-17T06:00:00Z')).toBe('10:00');
  });
  it('long dates and month titles in both locales', () => {
    expect(formatLongDate('2026-12-17T12:00:00+04:00', 'hy')).toBe('17 դեկտեմբեր 2026');
    expect(formatLongDate('2026-12-17T12:00:00+04:00', 'en')).toBe('17 December 2026');
    expect(formatMonth(2026, 12, 'hy')).toBe('Դեկտեմբեր 2026');
  });
  it('cx joins truthy class names', () => { expect(cx('a', false, 'b', null)).toBe('a b'); });
});
