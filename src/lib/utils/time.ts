import { MALTA_TIMEZONE } from '@/config/constants';

/**
 * Returns the current date/time components explicitly in Europe/Malta timezone.
 */
export function getMaltaTimeParts(dateInput: Date | string | number = new Date()): {
  year: number;
  month: number; // 1-12
  day: number;   // 1-31
  hour: number;  // 0-23
  minute: number;// 0-59
  second: number;// 0-59
  dayOfWeek: number; // 0=Sunday, 1=Monday, ..., 6=Saturday
} {
  const d = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: MALTA_TIMEZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
    weekday: 'short',
  });

  const parts = dtf.formatToParts(d);
  const partMap: Record<string, string> = {};
  for (const part of parts) {
    partMap[part.type] = part.value;
  }

  const weekdayStr = partMap['weekday'] || 'Sun';
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    year: parseInt(partMap['year'], 10) || d.getUTCFullYear(),
    month: parseInt(partMap['month'], 10) || d.getUTCMonth() + 1,
    day: parseInt(partMap['day'], 10) || d.getUTCDate(),
    hour: parseInt(partMap['hour'], 10) % 24 || 0,
    minute: parseInt(partMap['minute'], 10) || 0,
    second: parseInt(partMap['second'], 10) || 0,
    dayOfWeek: weekdayMap[weekdayStr] ?? 0,
  };
}

/**
 * Formats a timestamp into a clean Malta time string (e.g., "22:45" or "13 Sep, 22:45").
 */
export function formatMaltaTime(dateInput: Date | string | number, includeDate = false): string {
  const d = typeof dateInput === 'string' || typeof dateInput === 'number' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return 'Unavailable';

  const options: Intl.DateTimeFormatOptions = {
    timeZone: MALTA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };

  if (includeDate) {
    options.day = 'numeric';
    options.month = 'short';
  }

  return new Intl.DateTimeFormat('en-GB', options).format(d);
}

/**
 * Compute the age in seconds of an ISO timestamp relative to now.
 */
export function getTimestampAgeSeconds(isoString?: string): number {
  if (!isoString) return Infinity;
  const timestamp = new Date(isoString).getTime();
  if (isNaN(timestamp)) return Infinity;
  return Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
}

/**
 * Formats elapsed duration in seconds or minutes into "Xm Ys" or "Xh Ym".
 */
export function formatDurationHuman(minutes: number): string {
  if (minutes < 60) {
    return `${Math.round(minutes)}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = Math.round(minutes % 60);
  return `${hours}h ${remMinutes}m`;
}
