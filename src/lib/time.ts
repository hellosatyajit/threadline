import { Temporal } from '@js-temporal/polyfill';

export function validTimezone(timezone: string): boolean {
  try {
    Temporal.Now.zonedDateTimeISO(timezone);
    return true;
  } catch {
    return false;
  }
}

export function localDay(now: Date, timezone: string): string {
  return Temporal.Instant.from(now.toISOString())
    .toZonedDateTimeISO(timezone)
    .toPlainDate()
    .toString();
}

export function dateBounds(startDate: string, endDate: string, timezone: string) {
  const start = Temporal.PlainDate.from(startDate);
  const end = Temporal.PlainDate.from(endDate);
  if (Temporal.PlainDate.compare(start, end) >= 0 || start.until(end).days > 366) {
    throw new Error('History date range must be between one day and one year.');
  }
  return {
    start: start.toZonedDateTime(timezone).toInstant().toString(),
    end: end.toZonedDateTime(timezone).toInstant().toString(),
  };
}

export function formatDate(iso: string, timezone = 'UTC') {
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: timezone,
  }).format(new Date(iso));
}
