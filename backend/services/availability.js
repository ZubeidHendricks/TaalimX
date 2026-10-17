// Teacher weekly availability (wall-clock windows in the teacher's timezone), time off,
// and bookable slots for a given date.
const { query } = require('../db');
const ledger = require('./ledger');
const time = require('./time');

const MIN_NOTICE_MINUTES = 60;     // parents can't book a class starting within the next hour
const SLOT_STEP_MINUTES = 30;
const BUSY_STATUSES = ['scheduled', 'confirmed'];

async function loadTeacher(teacherId, runner = { query }) {
  const result = await runner.query(
    'SELECT id, timezone, lesson_duration_minutes, status FROM teachers WHERE id = $1', [teacherId]
  );
  return result.rows[0] || null;
}

async function defaultWindow() {
  const start = time.fromHHMM(await ledger.getSetting('default_availability_start', '08:00')) ?? 480;
  const end = time.fromHHMM(await ledger.getSetting('default_availability_end', '20:00')) ?? 1200;
  return { start, end: Math.max(end, start + 15) };
}

// [{ weekday, startMinute, endMinute }] plus whether these are platform defaults
async function getWeekly(teacherId, runner = { query }) {
  const rows = (await runner.query(
    `SELECT weekday, start_minute, end_minute FROM teacher_availability
     WHERE teacher_id = $1 ORDER BY weekday, start_minute`, [teacherId]
  )).rows;
  if (rows.length) {
    return { usingDefault: false, windows: rows.map(r => ({ weekday: r.weekday, startMinute: r.start_minute, endMinute: r.end_minute })) };
  }
  const { start, end } = await defaultWindow();
  return {
    usingDefault: true,
    windows: [0, 1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, startMinute: start, endMinute: end }))
  };
}

// Replaces the weekly schedule. windows: [{ weekday, start: 'HH:MM', end: 'HH:MM' }]
async function setWeekly(client, teacherId, windows) {
  const parsed = windows.map(w => ({ weekday: w.weekday, start: time.fromHHMM(w.start), end: time.fromHHMM(w.end) }));
  for (const w of parsed) {
    if (w.start === null || w.end === null || w.end <= w.start) throw Object.assign(new Error('Each window needs a start before its end'), { status: 400 });
  }
  // Reject overlapping windows on the same day
  const byDay = {};
  for (const w of parsed) (byDay[w.weekday] = byDay[w.weekday] || []).push(w);
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => a.start - b.start);
    for (let i = 1; i < list.length; i++) {
      if (list[i].start < list[i - 1].end) throw Object.assign(new Error('Availability windows on the same day overlap'), { status: 400 });
    }
  }
  await client.query('DELETE FROM teacher_availability WHERE teacher_id = $1', [teacherId]);
  for (const w of parsed) {
    await client.query(
      'INSERT INTO teacher_availability (teacher_id, weekday, start_minute, end_minute) VALUES ($1, $2, $3, $4)',
      [teacherId, w.weekday, w.start, w.end]
    );
  }
}

async function busyIntervals(teacherId, from, to, runner = { query }, { excludeClassId } = {}) {
  const classes = (await runner.query(
    `SELECT start_time, end_time FROM classes
     WHERE teacher_id = $1 AND status = ANY($2) AND start_time < $4 AND end_time > $3
       AND ($5::int IS NULL OR id <> $5)`,
    [teacherId, BUSY_STATUSES, from, to, excludeClassId || null]
  )).rows;
  const off = (await runner.query(
    `SELECT starts_at AS start_time, ends_at AS end_time FROM teacher_time_off
     WHERE teacher_id = $1 AND starts_at < $3 AND ends_at > $2`,
    [teacherId, from, to]
  )).rows;
  return [...classes, ...off].map(r => ({ start: new Date(r.start_time), end: new Date(r.end_time) }));
}

const overlaps = (aStart, aEnd, list) => list.some(b => aStart < b.end && aEnd > b.start);

// Whether [start, end) sits inside one of the teacher's windows (in their timezone).
function insideWindows(start, end, windows, tz) {
  const day = time.localDate(start, tz);
  const startMinute = time.localMinute(start, tz);
  const endMinute = startMinute + Math.round((end - start) / 60000);
  const weekday = time.weekdayOf(day);
  return windows.some(w => w.weekday === weekday && startMinute >= w.startMinute && endMinute <= w.endMinute);
}

// Bookable slots on dateStr (teacher's local date).
async function getSlots(teacherId, dateStr, { durationMinutes } = {}) {
  const teacher = await loadTeacher(teacherId);
  if (!teacher) return null;
  const tz = teacher.timezone || time.DEFAULT_TZ;
  const duration = durationMinutes || teacher.lesson_duration_minutes || 60;
  const { windows, usingDefault } = await getWeekly(teacherId);
  const weekday = time.weekdayOf(dateStr);
  const dayWindows = windows.filter(w => w.weekday === weekday);

  const dayStart = time.zonedToUtc(dateStr, 0, tz);
  const dayEnd = time.zonedToUtc(time.addDays(dateStr, 1), 0, tz);
  const busy = await busyIntervals(teacherId, dayStart, dayEnd);
  const earliest = Date.now() + MIN_NOTICE_MINUTES * 60e3;

  const slots = [];
  const step = Math.min(SLOT_STEP_MINUTES, duration);
  for (const w of dayWindows) {
    for (let m = w.startMinute; m + duration <= w.endMinute; m += step) {
      const start = time.zonedToUtc(dateStr, m, tz);
      const end = new Date(start.getTime() + duration * 60e3);
      if (start.getTime() < earliest || overlaps(start, end, busy)) continue;
      slots.push({ start: start.toISOString(), end: end.toISOString(), label: time.toHHMM(m) });
    }
  }
  return {
    date: dateStr, timezone: tz, durationMinutes: duration, usingDefault,
    windows: dayWindows.map(w => ({ start: time.toHHMM(w.startMinute), end: time.toHHMM(w.endMinute) })),
    slots,
    bookedSlots: busy.filter(b => b.start < dayEnd).map(b => ({ start: b.start.toISOString(), end: b.end.toISOString() }))
  };
}

// Bookable slots on dateStr as seen by a viewer in viewerTz. The viewer's day can span two of the
// teacher's days (Cairo teacher, Sydney parent), so we gather the teacher's slots for every teacher-local
// date that overlaps it, keep those starting inside the viewer's day, and label them in viewerTz.
async function getSlotsForViewer(teacherId, dateStr, viewerTz) {
  const teacher = await loadTeacher(teacherId);
  if (!teacher) return null;
  const tz = teacher.timezone || time.DEFAULT_TZ;
  if (!viewerTz || viewerTz === tz) {
    const same = await getSlots(teacherId, dateStr);
    return same && { ...same, viewerTimezone: tz, slots: same.slots.map(s => ({ ...s, teacherLabel: s.label })) };
  }

  const from = time.zonedToUtc(dateStr, 0, viewerTz);
  const to = time.zonedToUtc(time.addDays(dateStr, 1), 0, viewerTz);
  const teacherDates = [...new Set([time.localDate(from, tz), time.localDate(new Date(to.getTime() - 1), tz)])];
  const days = await Promise.all(teacherDates.map(d => getSlots(teacherId, d)));
  const slots = days.flatMap(day => day.slots)
    .filter(s => new Date(s.start) >= from && new Date(s.start) < to)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(s => ({ ...s, teacherLabel: s.label, label: time.toHHMM(time.localMinute(new Date(s.start), viewerTz)) }));
  const bookedSlots = days.flatMap(day => day.bookedSlots)
    .filter(b => new Date(b.start) < to && new Date(b.end) > from);
  return {
    date: dateStr, timezone: tz, viewerTimezone: viewerTz, durationMinutes: days[0].durationMinutes,
    usingDefault: days[0].usingDefault, windows: days[0].windows, slots, bookedSlots
  };
}

// Throws { status: 409 } when the teacher can't take [start, end). Pass a transaction
// client that already holds lockTeacher() to make check-then-insert race free.
async function assertBookable(runner, teacherId, start, end, opts = {}) {
  const teacher = await loadTeacher(teacherId, runner);
  const tz = teacher?.timezone || time.DEFAULT_TZ;
  const { windows } = await getWeekly(teacherId, runner);
  if (!insideWindows(start, end, windows, tz)) {
    throw Object.assign(new Error("That time is outside the teacher's available hours"), { status: 409, code: 'OUTSIDE_AVAILABILITY' });
  }
  const busy = await busyIntervals(teacherId, start, end, runner, opts);
  if (busy.length) {
    throw Object.assign(new Error('Teacher already has a class or time off at this time'), { status: 409, code: 'SLOT_TAKEN' });
  }
}

// Serialises bookings per teacher inside a transaction.
const lockTeacher = (client, teacherId) =>
  client.query('SELECT pg_advisory_xact_lock(7462000, $1::int)', [teacherId]);

module.exports = {
  MIN_NOTICE_MINUTES, getWeekly, setWeekly, getSlots, getSlotsForViewer, assertBookable, lockTeacher, busyIntervals, insideWindows, loadTeacher
};
