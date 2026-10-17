// Wall-clock helpers for IANA timezones (teachers' availability, people's local display).
// Handles DST: offsets are looked up per instant (e.g. Africa/Cairo, Australia/Sydney).
// Dates are 'YYYY-MM-DD' strings; times of day are minutes since midnight in that timezone.
const DEFAULT_TZ = 'Africa/Johannesburg';

const formatters = new Map();
function formatter(tz) {
  if (!formatters.has(tz)) {
    formatters.set(tz, new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
    }));
  }
  return formatters.get(tz);
}

function wallParts(date, tz = DEFAULT_TZ) {
  const p = Object.fromEntries(formatter(tz).formatToParts(date).map(x => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second };
}

// Milliseconds the timezone is ahead of UTC at `date`.
function offsetMs(date, tz = DEFAULT_TZ) {
  const p = wallParts(date, tz);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000;
}

const isValidDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

// The UTC instant for `minute` minutes after midnight on `dateStr` in `tz`.
function zonedToUtc(dateStr, minute, tz = DEFAULT_TZ) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minute);
  const first = guess - offsetMs(new Date(guess), tz);
  return new Date(guess - offsetMs(new Date(first), tz));
}

function localDate(date, tz = DEFAULT_TZ) {
  const p = wallParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

function localMinute(date, tz = DEFAULT_TZ) {
  const p = wallParts(date, tz);
  return p.hour * 60 + p.minute;
}

// 0 = Sunday, matching JS getDay() and teacher_availability.weekday
const weekdayOf = (dateStr) => new Date(`${dateStr}T00:00:00Z`).getUTCDay();

function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const toHHMM = (minute) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
function fromHHMM(s) {
  const match = /^(\d{2}):(\d{2})$/.exec(s || '');
  if (!match) return null;
  const minute = +match[1] * 60 + +match[2];
  return minute <= 1440 && +match[2] < 60 ? minute : null;
}

// Human-friendly time in the reader's timezone, e.g. "Mon 20 Oct, 16:00 GMT+2"
function formatForHumans(date, tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    timeZoneName: 'short'
  }).format(new Date(date));
}

// True for IANA names Intl understands, e.g. 'Africa/Cairo', 'Australia/Sydney'
function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  DEFAULT_TZ, isValidTimezone, wallParts, offsetMs, isValidDate, zonedToUtc, localDate, localMinute, weekdayOf, addDays,
  toHHMM, fromHHMM, formatForHumans
};
