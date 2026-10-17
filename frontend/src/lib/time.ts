// Lesson times are stored as UTC instants and shown in the viewer's own timezone
// (a teacher in Cairo and a parent in Sydney each see their local time).

// The browser's IANA zone, e.g. 'Australia/Sydney'
export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

const fmt = (options: Intl.DateTimeFormatOptions, timeZone?: string) => new Intl.DateTimeFormat(undefined, { timeZone, ...options })

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }
const DAY: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }
const SHORT_DAY: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }

// Pass a timeZone to show another person's local time (e.g. the teacher's)
export const formatTime = (d: string | Date, timeZone?: string) => fmt(TIME, timeZone).format(new Date(d))
export const formatDay = (d: string | Date, timeZone?: string) => fmt(DAY, timeZone).format(new Date(d))
export const formatShortDay = (d: string | Date, timeZone?: string) => fmt(SHORT_DAY, timeZone).format(new Date(d))
export const formatDateTime = (d: string | Date, timeZone?: string) => `${formatShortDay(d, timeZone)}, ${formatTime(d, timeZone)}`
export const formatWeekday = (d: string | Date, timeZone?: string) => fmt({ weekday: 'long' }, timeZone).format(new Date(d))

// 'YYYY-MM-DD' for a moment, in the viewer's (or the given) timezone
export const ymdLocal = (d: string | Date = new Date(), timeZone?: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d))

// Short zone name for labels: 'AEDT', 'GMT+2', 'EET'
export function timezoneAbbr(timeZone?: string, at: string | Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: 'short' })
      .formatToParts(new Date(at)).find(p => p.type === 'timeZoneName')
    return part?.value || ''
  } catch {
    return ''
  }
}

// 'Australia/Sydney' -> 'Sydney', 'America/Argentina/Buenos_Aires' -> 'Buenos Aires'
export const timezoneCity = (timeZone: string) => (timeZone.split('/').pop() || timeZone).replace(/_/g, ' ')

// 'Sydney time (AEDT)'
export const timezoneLabel = (timeZone: string) => {
  const abbr = timezoneAbbr(timeZone)
  return `${timezoneCity(timeZone)} time${abbr ? ` (${abbr})` : ''}`
}

const FALLBACK_TIMEZONES = [
  'UTC', 'Europe/London', 'Europe/Dublin', 'Europe/Paris', 'Europe/Berlin', 'Europe/Amsterdam', 'Europe/Istanbul',
  'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Casablanca',
  'Asia/Dubai', 'Asia/Riyadh', 'Asia/Qatar', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Dhaka', 'Asia/Jakarta',
  'Asia/Kuala_Lumpur', 'Asia/Singapore', 'Australia/Perth', 'Australia/Adelaide', 'Australia/Brisbane',
  'Australia/Sydney', 'Australia/Melbourne', 'Pacific/Auckland',
  'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Toronto', 'America/Sao_Paulo'
]

// Every IANA zone the browser knows (falls back to a short list on old browsers)
export function allTimezones(): string[] {
  try {
    const zones = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone')
    if (zones?.length) return zones.includes('UTC') ? zones : ['UTC', ...zones]
  } catch {
    // ignore
  }
  return FALLBACK_TIMEZONES
}

// Offset of a timezone from UTC at a moment, in minutes (e.g. Cairo in summer: +180)
function offsetMinutes(at: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(at).map(p => [p.type, p.value]))
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second)
  return Math.round((asUtc - at.getTime()) / 60000)
}

// Wall-clock 'YYYY-MM-DD' + 'HH:MM' in a timezone -> ISO instant (handles daylight saving)
export function zonedToIso(date: string, hhmm: string, timeZone: string) {
  const naive = new Date(`${date}T${hhmm}:00Z`)
  let instant = new Date(naive.getTime() - offsetMinutes(naive, timeZone) * 60000)
  // A second pass settles times near a daylight-saving change
  instant = new Date(naive.getTime() - offsetMinutes(instant, timeZone) * 60000)
  return instant.toISOString()
}

export function addDaysYmd(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// Formats a 'YYYY-MM-DD' calendar date (not a moment) without timezone drift
export function formatYmd(ymd: string, options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(new Date(`${ymd}T00:00:00Z`))
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
// Teaching weeks usually start on Monday
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]

// 'HH:MM' label -> part of day, for grouping slots
export function partOfDay(label: string): 'Morning' | 'Afternoon' | 'Evening' {
  const hour = parseInt(label.slice(0, 2), 10)
  if (hour < 12) return 'Morning'
  if (hour < 17) return 'Afternoon'
  return 'Evening'
}

export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
