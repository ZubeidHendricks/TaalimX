#!/usr/bin/env node
// End-to-end check of the global setup against a running local API: a teacher in Cairo
// pricing in USD, booked by a parent in Sydney. Needs the demo seed (omar.teacher / mariam.parent).
// Usage: API=http://localhost:4000 node scripts/e2e-global.js   (local DB only)
require('dotenv').config();
const { pool } = require('../db');
const time = require('../services/time');

const API = process.env.API || `http://localhost:${process.env.PORT || 4000}`;
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) {
  console.error('Refusing to run: DATABASE_URL is not a local database.');
  process.exit(1);
}
const DEMO = 'demo.taalimx.local';
const PASSWORD = 'Demo1234!';
const SYD = 'Australia/Sydney';
const CAI = 'Africa/Cairo';

let failures = 0;
const check = (label, ok, extra) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && extra !== undefined ? `  -> ${JSON.stringify(extra).slice(0, 400)}` : ''}`);
  if (!ok) failures++;
};

async function call(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const login = async (who, timezone) =>
  (await call('POST', '/api/auth/login', { body: { email: `${who}@${DEMO}`, password: PASSWORD, timezone } })).body;

async function main() {
  const mariam = await login('mariam.parent', SYD);
  const omar = await login('omar.teacher', CAI);
  const nadia = await login('nadia.parent');
  check('demo accounts sign in with their timezones', mariam.user?.timezone === SYD && omar.user?.timezone === CAI,
    { mariam: mariam.user, omar: omar.user });

  const badTz = await call('PUT', '/api/auth/timezone', { token: mariam.token, body: { timezone: 'Mars/Olympus' } });
  check('unknown timezone rejected', badTz.status === 400, badTz.body);

  const teacherId = (await pool.query(`SELECT id FROM teachers WHERE email = $1`, [`omar.teacher@${DEMO}`])).rows[0].id;
  const profile = await call('GET', `/api/search/teachers/${teacherId}`, { token: mariam.token });
  check('teacher profile shows USD and Cairo', profile.body.currency === 'USD' && profile.body.timezone === CAI, profile.body);

  // A Sydney day a few days out; Omar teaches Sun–Thu 16:00–21:00 Cairo time
  let sydDay = time.addDays(time.localDate(new Date(), SYD), 3);
  let slots;
  for (let i = 0; i < 7; i++, sydDay = time.addDays(sydDay, 1)) {
    slots = await call('GET', `/api/search/teachers/${teacherId}/availability?date=${sydDay}&tz=${encodeURIComponent(SYD)}`,
      { token: mariam.token });
    if (slots.body.slots?.length) break;
  }
  const list = slots.body.slots || [];
  check('slots found for a Sydney day', list.length > 0, slots.body);
  check('every slot starts on that Sydney day',
    list.every(s => time.localDate(new Date(s.start), SYD) === sydDay), list.slice(0, 3));
  check('labels are Sydney time',
    list.every(s => s.label === time.toHHMM(time.localMinute(new Date(s.start), SYD))), list.slice(0, 3));
  check("teacher labels are inside Omar's Cairo hours",
    list.every(s => s.teacherLabel >= '16:00' && s.teacherLabel <= '20:00' &&
      s.teacherLabel === time.toHHMM(time.localMinute(new Date(s.start), CAI))), list.slice(0, 3));
  check('labels differ from the teacher view (8–9 hours apart)', list[0] && list[0].label !== list[0].teacherLabel, list[0]);

  const student = (await pool.query(
    `SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id JOIN users u ON u.id = p.user_id WHERE u.email = $1`,
    [`mariam.parent@${DEMO}`])).rows[0];
  const slot = list[0];
  const booked = await call('POST', '/api/classes', { token: mariam.token, body: {
    teacherId, studentId: student.id, subject: 'Tajweed', startTime: slot.start, endTime: slot.end
  } });
  check('Sydney parent books on her Stripe card', booked.status === 201 && booked.body.status === 'confirmed', booked.body);
  check('class is in USD', booked.body.currency === 'USD' && Number(booked.body.price_per_lesson) === 25, booked.body);
  const payment = (await pool.query('SELECT currency, payment_method, amount FROM payments WHERE class_id = $1', [booked.body.id])).rows[0];
  check('pay-after payment is USD on Stripe', payment?.currency === 'USD' && payment.payment_method === 'stripe', payment);

  // Nadia only has a PayFast card, which can't pay in USD
  const nadiaStudent = (await pool.query(
    `SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id JOIN users u ON u.id = p.user_id WHERE u.email = $1 LIMIT 1`,
    [`nadia.parent@${DEMO}`])).rows[0];
  const slot2 = list[list.length - 1];
  const nadiaTry = await call('POST', '/api/classes', { token: nadia.token, body: {
    teacherId, studentId: nadiaStudent.id, subject: 'Arabic', startTime: slot2.start, endTime: slot2.end, payment: 'card'
  } });
  check('rand-only card cannot book a USD teacher', nadiaTry.status === 400 && nadiaTry.body.code === 'NO_SAVED_CARD' &&
    /USD/.test(nadiaTry.body.error), nadiaTry.body);

  const providers = await call('GET', '/api/checkout/providers?currency=USD', { token: mariam.token });
  check('PayFast is never offered for USD', Array.isArray(providers.body) && !providers.body.some(p => p.id === 'payfast'), providers.body);

  // Each person is told the time in their own timezone
  const rows = (await pool.query(
    `SELECT u.email, n.body FROM notifications n JOIN users u ON u.id = n.user_id
     WHERE n.type = 'class_booked' AND n.channel = 'in_app' AND (n.data->>'classId')::int = $1`, [booked.body.id])).rows;
  const teacherMsg = rows.find(r => r.email.startsWith('omar'))?.body || '';
  const parentMsg = rows.find(r => r.email.startsWith('mariam'))?.body || '';
  const fmt = (tz) => time.formatForHumans(slot.start, tz);
  check('teacher notification in Cairo time', teacherMsg.includes(fmt(CAI)), { teacherMsg, expected: fmt(CAI) });
  check('parent notification in Sydney time', parentMsg.includes(fmt(SYD)), { parentMsg, expected: fmt(SYD) });

  // Currency change only affects new bookings
  const toEgp = await call('PUT', '/api/teachers/teaching-profile', { token: omar.token, body: { currency: 'EGP', lessonPrice: 1200 } });
  check('teacher can switch to EGP', toEgp.status === 200 && toEgp.body.currency === 'EGP', toEgp.body);
  const unchanged = (await pool.query('SELECT currency FROM classes WHERE id = $1', [booked.body.id])).rows[0];
  check('existing booking stays in USD', unchanged.currency === 'USD', unchanged);
  const badCurrency = await call('PUT', '/api/teachers/teaching-profile', { token: omar.token, body: { currency: 'XYZ' } });
  check('unsupported currency rejected', badCurrency.status === 400, badCurrency.body);
  await call('PUT', '/api/teachers/teaching-profile', { token: omar.token, body: { currency: 'USD', lessonPrice: 25 } });

  // Teacher hours can be saved in a new timezone
  const hours = await call('PUT', '/api/teachers/availability', { token: omar.token, body: {
    timezone: CAI, windows: [0, 1, 2, 3, 4].map(weekday => ({ weekday, start: '16:00', end: '21:00' }))
  } });
  check('teacher saves hours with timezone', hours.status === 200 && hours.body.timezone === CAI, hours.body);
  const badHours = await call('PUT', '/api/teachers/availability', { token: omar.token, body: { timezone: 'Nope/Nope', windows: [] } });
  check('hours with unknown timezone rejected', badHours.status === 400, badHours.body);

  // International bank details
  const bank = await call('PUT', '/api/teachers/payout-details', { token: omar.token, body: {
    bankCountry: 'EG', bankName: 'CIB', accountHolder: 'Omar Farouk', accountNumber: 'EG38 0019 0005 0000 0000 2631 8000 2', swift: 'CIBEEGCX'
  } });
  check('IBAN + SWIFT accepted without a branch code', bank.status === 200, bank.body);
  const zaNoBranch = await call('PUT', '/api/teachers/payout-details', { token: omar.token, body: {
    bankCountry: 'ZA', bankName: 'FNB', accountHolder: 'Omar Farouk', accountNumber: '62000000000'
  } });
  check('South African accounts still need a branch code', zaNoBranch.status === 400, zaNoBranch.body);

  // Clean up the booking so the check can run again
  await call('POST', `/api/classes/${booked.body.id}/cancel`, { token: mariam.token, body: { reason: 'e2e cleanup' } });

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  await pool.end();
  process.exit(failures ? 1 : 0);
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
