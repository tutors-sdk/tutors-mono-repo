/**
 * Release times as the lecturer types them and reads them back (Rules 0963-0965). They are UTC throughout: a
 * datetime-local field carries no time zone, so what is typed in it is read as UTC and never as local time.
 */
const FIELD_VALUE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MONDAY = 1;

/** The UTC instant a datetime-local value names, or null when it is not a whole, real date and time. */
export function releaseInstant(fieldValue: string): string | null {
  if (!FIELD_VALUE.test(fieldValue)) return null;
  const time = Date.parse(`${fieldValue}:00.000Z`);
  if (Number.isNaN(time)) return null;
  const instant = new Date(time).toISOString();
  // Date.parse rolls 30 February over into March.
  return releaseField(instant) === fieldValue ? instant : null;
}

/** An instant as a datetime-local value, in UTC. */
export function releaseField(instant: string): string {
  return instant.slice(0, 16);
}

/** Where a new schedule starts: a week after the course's latest one, or else next Monday at 09:00 UTC. */
export function suggestedRelease(scheduled: string[], now: number): string {
  const latest = Math.max(...scheduled.map((instant) => Date.parse(instant)));
  if (latest > now) return new Date(latest + WEEK_MS).toISOString();
  const monday = new Date(now);
  monday.setUTCDate(monday.getUTCDate() + ((MONDAY + 7 - monday.getUTCDay()) % 7 || 7));
  monday.setUTCHours(9, 0, 0, 0);
  return monday.toISOString();
}

const formatted = (instant: string, locale: string, zone: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", ...zone }).format(new Date(instant));

/** The instant in UTC, saying so: "Mon, Jul 5, 2027, 09:00 UTC". */
export function inUtc(instant: string, locale: string): string {
  return formatted(instant, locale, { timeZone: "UTC", timeZoneName: "short" });
}

/** The same instant on the clock of `timeZone`, daylight saving on that date included. */
export function inZone(instant: string, locale: string, timeZone: string): string {
  return formatted(instant, locale, { timeZone });
}

/** The time zone this computer is set to, such as "Europe/Dublin". */
export function ownTimeZone(): string {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}
