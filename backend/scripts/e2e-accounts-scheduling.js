#!/usr/bin/env node
// End-to-end check of email verification, password reset, SA-time availability, booking
// clashes, weekly series and notifications against a running local API.
// Usage: API=http://localhost:4000 node scripts/e2e-accounts-scheduling.js   (local DB only)
require('dotenv').config();
const { pool } = require('../db');
const accounts = require('../services/accounts');
const time = require('../services/time');

const API = process.env.API || `http://localhost:${process.env.PORT || 4000}`;
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) {
  console.error('Refusing to run: DATABASE_URL is not a local database.');
  process.exit(1);
}

let failures = 0;
const check = (label, ok, extra) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && extra !== undefined ? `  -> ${JSON.stringify(extra).slice(0, 300)}` : ''}`);
  if (!ok) failures++;
};

async function call(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json };
}

const nextWeekday = (weekday, minDaysAhead) => {
  let d = time.addDays(time.localDate(new Date()), minDaysAhead);
  while (time.weekdayOf(d) !== weekday) d = time.addDays(d, 1);
  return d;
};

async function main() {
  const stamp = Date.now();
  const parentEmail = `e2e.parent.${stamp}@example.com`;
  const teacherEmail = `e2e.teacher.${stamp}@example.com`;

  // ---------- Accounts ----------
  const reg = await call('POST', '/api/auth/register', { body: {
    email: parentEmail, password: 'Password123', role: 'parent', firstName: 'Amina', lastName: 'Test', phoneNumber: '0821234567'
  } });
  check('register parent', reg.status === 201 && reg.body.user.emailVerified === false, reg.body);
  let parentToken = reg.body.token;
  const parentUserId = reg.body.user.id;

  const verifyToken = await accounts.createToken(parentUserId, 'email_verify');
  const verified = await call('POST', '/api/auth/verify-email', { body: { token: verifyToken } });
  check('verify email', verified.status === 200, verified.body);
  const me = await call('GET', '/api/auth/me', { token: parentToken });
  check('me shows emailVerified', me.body.user?.emailVerified === true, me.body);
  const reused = await call('POST', '/api/auth/verify-email', { body: { token: verifyToken } });
  check('verification token is single use', reused.status === 400, reused.body);

  const unknown = await call('POST', '/api/auth/forgot-password', { body: { email: `nobody.${stamp}@example.com` } });
  const known = await call('POST', '/api/auth/forgot-password', { body: { email: parentEmail } });
  check('forgot-password answers the same for unknown emails', unknown.status === 200 && known.status === 200 &&
    unknown.body.message === known.body.message, { unknown: unknown.body, known: known.body });

  await new Promise(r => setTimeout(r, 1100)); // tokens have 1s resolution
  const resetToken = await accounts.createToken(parentUserId, 'password_reset');
  const reset = await call('POST', '/api/auth/reset-password', { body: { token: resetToken, password: 'NewPassword456' } });
  check('reset password', reset.status === 200, reset.body);
  const oldSession = await call('GET', '/api/auth/me', { token: parentToken });
  check('old session is signed out after reset', oldSession.status === 401, oldSession.body);
  const badLogin = await call('POST', '/api/auth/login', { body: { email: parentEmail, password: 'Password123' } });
  check('old password no longer works', badLogin.status === 401);
  const login = await call('POST', '/api/auth/login', { body: { email: parentEmail.toUpperCase(), password: 'NewPassword456' } });
  check('login with new password (case-insensitive email)', login.status === 200, login.body);
  parentToken = login.body.token;
  const resetAgain = await call('POST', '/api/auth/reset-password', { body: { token: resetToken, password: 'Another789' } });
  check('reset token is single use', resetAgain.status === 400);

  // ---------- Teacher with SA-time availability ----------
  const treg = await call('POST', '/api/auth/register', { body: {
    email: teacherEmail, password: 'Password123', role: 'teacher', firstName: 'Bilal', lastName: 'Test', phoneNumber: '0831234567'
  } });
  const teacherToken = treg.body.token;
  const teacherId = (await pool.query(
    `UPDATE teachers SET status = 'approved', lesson_price = 160, lesson_duration_minutes = 60, currency = 'ZAR'
     WHERE user_id = $1 RETURNING id`, [treg.body.user.id])).rows[0].id;

  const putAvail = await call('PUT', '/api/teachers/availability', { token: teacherToken, body: {
    windows: [{ weekday: 1, start: '15:00', end: '17:00' }]
  } });
  check('teacher saves weekly hours', putAvail.status === 200 && putAvail.body.usingDefault === false, putAvail.body);
  const overlapping = await call('PUT', '/api/teachers/availability', { token: teacherToken, body: {
    windows: [{ weekday: 1, start: '15:00', end: '17:00' }, { weekday: 1, start: '16:00', end: '18:00' }]
  } });
  check('overlapping windows rejected', overlapping.status === 400, overlapping.body);

  const monday = nextWeekday(1, 2);
  const slots = await call('GET', `/api/search/teachers/${teacherId}/availability?date=${monday}`, { token: parentToken });
  check('slots are in SA time', JSON.stringify(slots.body.slots?.map(s => s.label)) === '["15:00","15:30","16:00"]', slots.body);
  check('15:00 SA slot is 13:00 UTC', slots.body.slots?.[0]?.start === `${monday}T13:00:00.000Z`, slots.body.slots?.[0]);
  const tuesday = await call('GET', `/api/search/teachers/${teacherId}/availability?date=${time.addDays(monday, 1)}`, { token: parentToken });
  check('no slots on a day off', tuesday.body.slots?.length === 0, tuesday.body);

  // Parent with a child and a saved card
  const student = await call('POST', '/api/students', { token: parentToken, body: {
    firstName: 'Zayd', lastName: 'Test', dateOfBirth: '2016-05-01', arabicRecitationLevel: 'beginner'
  } });
  check('add child', student.status === 201, student.body);
  const parentId = (await pool.query('SELECT id FROM parents WHERE user_id = $1', [parentUserId])).rows[0].id;
  await pool.query(
    `INSERT INTO payment_methods (parent_id, provider, provider_token, brand, last4, is_default, status)
     VALUES ($1, 'payfast', 'e2e-token', 'Visa', '1111', TRUE, 'active')`, [parentId]);

  const book = (startMinute, date = monday) => {
    const start = time.zonedToUtc(date, startMinute);
    return call('POST', '/api/classes', { token: parentToken, body: {
      teacherId, studentId: student.body.id, subject: 'Tajweed',
      startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600e3).toISOString()
    } });
  };
  const outside = await book(14 * 60);
  check('booking outside hours rejected', outside.status === 409 && outside.body.code === 'OUTSIDE_AVAILABILITY', outside.body);
  const first = await book(15 * 60);
  check('booking inside hours confirmed on card', first.status === 201 && first.body.status === 'confirmed', first.body);
  const clash = await book(15 * 60 + 30);
  check('overlapping booking rejected', clash.status === 409 && clash.body.code === 'SLOT_TAKEN', clash.body);
  const [a, b] = await Promise.all([book(16 * 60), book(16 * 60)]);
  check('simultaneous bookings: exactly one wins', [a.status, b.status].sort().join() === '201,409', [a.body, b.body]);

  const timeOff = await call('POST', '/api/teachers/time-off', { token: teacherToken, body: {
    startsAt: time.zonedToUtc(monday, 0).toISOString(), endsAt: time.zonedToUtc(time.addDays(monday, 1), 0).toISOString()
  } });
  check('time off over booked classes rejected', timeOff.status === 409 && timeOff.body.code === 'CLASSES_BOOKED', timeOff.body);

  // ---------- Weekly series ----------
  const seriesStart = time.zonedToUtc(time.addDays(monday, 7), 15 * 60);
  const series = await call('POST', '/api/classes/recurring', { token: parentToken, body: {
    teacherId, studentId: student.body.id, subject: 'Tajweed', startTime: seriesStart.toISOString()
  } });
  check('weekly series booked', series.status === 201 && series.body.created >= 1, series.body);
  const list = await call('GET', '/api/classes/recurring', { token: parentToken });
  const mine = list.body.find?.(x => x.id === series.body.series?.id);
  check('series listed with SA start time', mine?.start_time_local === '15:00' && mine.weekday === 1, list.body);
  const teacherSeries = await call('GET', '/api/classes/recurring', { token: teacherToken });
  check('teacher sees the series', teacherSeries.body.some?.(x => x.id === series.body.series?.id), teacherSeries.body);
  const dupe = await call('POST', '/api/classes/recurring', { token: parentToken, body: {
    teacherId, studentId: student.body.id, subject: 'Tajweed', startTime: seriesStart.toISOString()
  } });
  check('second series in the same slot rejected', dupe.status === 409, dupe.body);
  const generatedAgain = await require('../services/booking').generateForSeries(series.body.series.id);
  check('re-running generation creates nothing new', generatedAgain.created === 0, generatedAgain);
  const stop = await call('POST', `/api/classes/recurring/${series.body.series.id}/cancel`, { token: parentToken });
  check('stop weekly lessons cancels future lessons', stop.status === 200 && stop.body.cancelledClasses === series.body.created, stop.body);

  // ---------- Notifications ----------
  const inbox = await call('GET', '/api/notifications', { token: teacherToken });
  const types = (inbox.body.items || []).map(n => n.type);
  check('teacher notified of booking, series and stop',
    types.includes('class_booked') && types.includes('series_booked') && types.includes('series_cancelled'), types);
  check('unread count', inbox.body.unread >= 3, inbox.body.unread);
  const readAll = await call('POST', '/api/notifications/read-all', { token: teacherToken });
  check('mark all read', readAll.body.unread === 0, readAll.body);
  const noNumber = await call('PUT', '/api/notifications/preferences', { token: parentToken, body: { whatsappEnabled: true } });
  check('WhatsApp needs a number', noNumber.status === 400, noNumber.body);
  const prefs = await call('PUT', '/api/notifications/preferences', { token: parentToken, body: {
    whatsappEnabled: true, whatsappNumber: '+27 82 123 4567', remindersEnabled: true
  } });
  check('WhatsApp number normalised', prefs.body.whatsappNumber === '+27821234567' && prefs.body.whatsappEnabled, prefs.body);
  const emails = (await pool.query(
    `SELECT type FROM notifications WHERE user_id = $1 AND channel = 'email'`, [parentUserId])).rows.map(r => r.type);
  check('verification and reset emails queued', emails.includes('email_verify') && emails.includes('password_reset'), emails);

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  await pool.end();
  process.exit(failures ? 1 : 0);
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
