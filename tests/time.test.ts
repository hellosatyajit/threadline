import { describe, expect, it } from 'vitest';
import { dateBounds, localDay, validTimezone } from '../src/lib/time';

describe('time boundaries', () => {
  it('resolves an Indian calendar day to UTC without leaking the next day', () => {
    expect(dateBounds('2026-11-03', '2026-11-04', 'Asia/Kolkata')).toEqual({
      start: '2026-11-02T18:30:00Z',
      end: '2026-11-03T18:30:00Z',
    });
  });
  it('uses a 25-hour day when daylight saving time ends', () => {
    const { start, end } = dateBounds('2026-11-01', '2026-11-02', 'America/New_York');
    expect((Date.parse(end) - Date.parse(start)) / 3600000).toBe(25);
  });
  it('uses a 23-hour day when daylight saving time starts', () => {
    const { start, end } = dateBounds('2026-03-08', '2026-03-09', 'America/New_York');
    expect((Date.parse(end) - Date.parse(start)) / 3600000).toBe(23);
  });
  it('handles local dates crossing UTC midnight', () => {
    expect(localDay(new Date('2026-11-02T20:00:00Z'), 'Asia/Kolkata')).toBe('2026-11-03');
  });
  it('rejects invalid and unbounded date inputs', () => {
    expect(validTimezone('Not/AZone')).toBe(false);
    expect(() => dateBounds('2026-02-30', '2026-03-02', 'UTC')).toThrow();
    expect(() => dateBounds('2026-11-04', '2026-11-03', 'UTC')).toThrow();
    expect(() => dateBounds('2020-01-01', '2026-11-03', 'UTC')).toThrow();
  });
});
