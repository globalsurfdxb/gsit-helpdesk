/**
 * Business hours for SLA clocks. The hours come from the SLA policy; the time zone comes from the client
 * company, so a London client on a Mon–Fri 09:00–18:00 policy is counted in London time, with daylight
 * saving from the real calendar. Public holidays are not counted yet.
 */
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Weekly hours
// ---------------------------------------------------------------------------

/** ISO weekdays: 1 = Monday … 7 = Sunday */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type Weekday = (typeof WEEKDAYS)[number];
export const WEEKDAY_SHORT: Record<Weekday, string> = { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' };

export interface BusinessHours {
  /** Clocks run around the clock; days and times are ignored */
  alwaysOpen: boolean;
  days: Weekday[];
  /** Minutes after local midnight, e.g. 540 = 09:00 */
  startMinute: number;
  /** Minutes after local midnight, up to 1440 (midnight at the end of the day) */
  endMinute: number;
}

export const ALWAYS_OPEN: BusinessHours = { alwaysOpen: true, days: [1, 2, 3, 4, 5], startMinute: 9 * 60, endMinute: 18 * 60 };
export const OFFICE_HOURS: BusinessHours = { alwaysOpen: false, days: [1, 2, 3, 4, 5], startMinute: 9 * 60, endMinute: 18 * 60 };

export const businessHoursSchema = z
  .object({
    alwaysOpen: z.boolean(),
    days: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .transform((days): Weekday[] => WEEKDAYS.filter((d) => days.includes(d))),
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .refine((h) => h.alwaysOpen || h.days.length > 0, { error: 'Choose at least one working day', path: ['days'] })
  .refine((h) => h.alwaysOpen || h.startMinute < h.endMinute, { error: 'The end time must be after the start time', path: ['endMinute'] });

/** "09:00" from 540; 1440 shows as "24:00" */
export const minuteToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** 540 from "09:00"; null when not a time */
export function timeToMinute(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && minutes <= 1440 ? minutes : null;
}

/** "Mon–Fri", "Mon–Thu, Sat", "Every day" */
export function formatDays(days: readonly Weekday[]): string {
  const sorted = WEEKDAYS.filter((d) => days.includes(d));
  if (sorted.length === 7) return 'Every day';
  const runs: Weekday[][] = [];
  for (const d of sorted) {
    const run = runs.at(-1);
    if (run && run.at(-1)! + 1 === d) run.push(d);
    else runs.push([d]);
  }
  return runs.map((r) => (r.length > 2 ? `${WEEKDAY_SHORT[r[0]!]}–${WEEKDAY_SHORT[r.at(-1)!]}` : r.map((d) => WEEKDAY_SHORT[d]).join(', '))).join(', ');
}

/** "24/7" or "Mon–Fri, 09:00–18:00" */
export function formatBusinessHours(h: BusinessHours): string {
  if (h.alwaysOpen) return '24/7';
  return `${formatDays(h.days)}, ${minuteToTime(h.startMinute)}–${minuteToTime(h.endMinute)}`;
}

// ---------------------------------------------------------------------------
// Time zones
// ---------------------------------------------------------------------------

export interface TimeZoneOption {
  id: string;
  /** e.g. "London" */
  city: string;
  /** e.g. "United Kingdom" */
  region: string;
  /** Country names (as typed in addresses) that default to this zone */
  countries: string[];
}

/** Where GS clients are: the UAE and the Gulf, the UK and Europe. Daylight saving follows each zone's calendar. */
export const TIME_ZONES: TimeZoneOption[] = [
  { id: 'Asia/Dubai', city: 'Dubai', region: 'United Arab Emirates', countries: ['united arab emirates', 'uae'] },
  { id: 'Asia/Muscat', city: 'Muscat', region: 'Oman', countries: ['oman'] },
  { id: 'Asia/Qatar', city: 'Doha', region: 'Qatar', countries: ['qatar'] },
  { id: 'Asia/Bahrain', city: 'Manama', region: 'Bahrain', countries: ['bahrain'] },
  { id: 'Asia/Kuwait', city: 'Kuwait City', region: 'Kuwait', countries: ['kuwait'] },
  { id: 'Asia/Riyadh', city: 'Riyadh', region: 'Saudi Arabia', countries: ['saudi arabia', 'ksa'] },
  {
    id: 'Europe/London',
    city: 'London',
    region: 'United Kingdom',
    countries: ['united kingdom', 'uk', 'england', 'scotland', 'wales', 'northern ireland', 'great britain'],
  },
  { id: 'Europe/Dublin', city: 'Dublin', region: 'Ireland', countries: ['ireland'] },
  { id: 'Europe/Lisbon', city: 'Lisbon', region: 'Portugal', countries: ['portugal'] },
  { id: 'Europe/Paris', city: 'Paris', region: 'France', countries: ['france'] },
  { id: 'Europe/Brussels', city: 'Brussels', region: 'Belgium', countries: ['belgium'] },
  { id: 'Europe/Amsterdam', city: 'Amsterdam', region: 'Netherlands', countries: ['netherlands', 'the netherlands', 'holland'] },
  { id: 'Europe/Luxembourg', city: 'Luxembourg', region: 'Luxembourg', countries: ['luxembourg'] },
  { id: 'Europe/Berlin', city: 'Berlin', region: 'Germany', countries: ['germany'] },
  { id: 'Europe/Zurich', city: 'Zurich', region: 'Switzerland', countries: ['switzerland'] },
  { id: 'Europe/Vienna', city: 'Vienna', region: 'Austria', countries: ['austria'] },
  { id: 'Europe/Madrid', city: 'Madrid', region: 'Spain', countries: ['spain'] },
  { id: 'Europe/Rome', city: 'Rome', region: 'Italy', countries: ['italy'] },
  { id: 'Europe/Copenhagen', city: 'Copenhagen', region: 'Denmark', countries: ['denmark'] },
  { id: 'Europe/Oslo', city: 'Oslo', region: 'Norway', countries: ['norway'] },
  { id: 'Europe/Stockholm', city: 'Stockholm', region: 'Sweden', countries: ['sweden'] },
  { id: 'Europe/Warsaw', city: 'Warsaw', region: 'Poland', countries: ['poland'] },
  { id: 'Europe/Prague', city: 'Prague', region: 'Czechia', countries: ['czechia', 'czech republic'] },
  { id: 'Europe/Budapest', city: 'Budapest', region: 'Hungary', countries: ['hungary'] },
  { id: 'Europe/Helsinki', city: 'Helsinki', region: 'Finland', countries: ['finland'] },
  { id: 'Europe/Athens', city: 'Athens', region: 'Greece', countries: ['greece'] },
  { id: 'Europe/Bucharest', city: 'Bucharest', region: 'Romania', countries: ['romania'] },
  { id: 'Asia/Nicosia', city: 'Nicosia', region: 'Cyprus', countries: ['cyprus'] },
  { id: 'Europe/Istanbul', city: 'Istanbul', region: 'Türkiye', countries: ['turkey', 'türkiye', 'turkiye'] },
];

export const DEFAULT_TIME_ZONE = 'Asia/Dubai';

export const timeZoneSchema = z.string().refine((id) => TIME_ZONES.some((tz) => tz.id === id), { error: 'Choose a time zone from the list' });

export const timeZoneOf = (id: string) => TIME_ZONES.find((z) => z.id === id);

/** "London time"; the zone id when it is not in the list */
export const timeZoneLabel = (id: string) => `${timeZoneOf(id)?.city ?? id} time`;

/** The zone for an address country, e.g. "United Kingdom" → Europe/London; Dubai when unknown */
export function timeZoneForCountry(country: string | null | undefined): string {
  const c = country?.trim().toLowerCase();
  return (c && TIME_ZONES.find((tz) => tz.countries.includes(c))?.id) || DEFAULT_TIME_ZONE;
}

// ---------------------------------------------------------------------------
// Counting working time
// ---------------------------------------------------------------------------

const MINUTE = 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function wallClock(ms: number, timeZone: string) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, f);
  }
  const n: Record<string, number> = {};
  for (const p of f.formatToParts(ms)) if (p.type !== 'literal') n[p.type] = Number(p.value);
  return { year: n.year!, month: n.month!, day: n.day!, hour: n.hour! % 24, minute: n.minute!, second: n.second! };
}

/** How far the zone's wall clock is ahead of UTC at this instant */
function offsetAt(ms: number, timeZone: string) {
  const w = wallClock(ms, timeZone);
  return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(ms / 1000) * 1000;
}

/** The instant a local date and minute-of-day happen in the zone */
function zonedInstant(year: number, month: number, day: number, minuteOfDay: number, timeZone: string) {
  const guess = Date.UTC(year, month - 1, day, 0, minuteOfDay);
  const first = guess - offsetAt(guess, timeZone);
  const second = guess - offsetAt(first, timeZone);
  return second;
}

interface LocalDay {
  year: number;
  month: number;
  day: number;
}

const localDay = (ms: number, timeZone: string): LocalDay => {
  const w = wallClock(ms, timeZone);
  return { year: w.year, month: w.month, day: w.day };
};

const nextDay = (d: LocalDay): LocalDay => {
  const n = new Date(Date.UTC(d.year, d.month - 1, d.day + 1));
  return { year: n.getUTCFullYear(), month: n.getUTCMonth() + 1, day: n.getUTCDate() };
};

const weekdayOf = (d: LocalDay) => (((new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay() + 6) % 7) + 1) as Weekday;

/** The working window of a local day, or null on a day off */
function windowOf(d: LocalDay, hours: BusinessHours, timeZone: string): [number, number] | null {
  if (!hours.days.includes(weekdayOf(d))) return null;
  return [zonedInstant(d.year, d.month, d.day, hours.startMinute, timeZone), zonedInstant(d.year, d.month, d.day, hours.endMinute, timeZone)];
}

/** Ten years of days: enough for any target (at most 90 days of working time), and a stop if the hours are empty */
const MAX_DAYS = 3660;

/** The instant `minutes` of working time after `fromMs`, e.g. 4 hours after 17:30 Thursday is 12:30 Friday on office hours. */
export function addWorkingMinutes(fromMs: number, minutes: number, hours: BusinessHours, timeZone: string): number {
  let left = Math.max(0, minutes) * MINUTE;
  if (hours.alwaysOpen || !hours.days.length) return fromMs + left;
  let day = localDay(fromMs, timeZone);
  for (let i = 0; i < MAX_DAYS; i++) {
    const w = windowOf(day, hours, timeZone);
    if (w) {
      const start = Math.max(fromMs, w[0]);
      if (start < w[1]) {
        if (left <= w[1] - start) return start + left;
        left -= w[1] - start;
      }
    }
    day = nextDay(day);
  }
  return fromMs + left;
}

/** Working time between two instants, in milliseconds (0 when `toMs` is not after `fromMs`) */
export function workingMsBetween(fromMs: number, toMs: number, hours: BusinessHours, timeZone: string): number {
  if (toMs <= fromMs) return 0;
  if (hours.alwaysOpen || !hours.days.length) return toMs - fromMs;
  let total = 0;
  let day = localDay(fromMs, timeZone);
  for (let i = 0; i < MAX_DAYS; i++) {
    if (zonedInstant(day.year, day.month, day.day, 0, timeZone) >= toMs) break;
    const w = windowOf(day, hours, timeZone);
    if (w) total += Math.max(0, Math.min(toMs, w[1]) - Math.max(fromMs, w[0]));
    day = nextDay(day);
  }
  return total;
}
