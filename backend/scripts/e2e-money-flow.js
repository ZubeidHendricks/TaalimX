#!/usr/bin/env node
// End-to-end check of the marketplace money flow against a running local API:
// parent books -> pays with PayFast (simulated signed ITN) -> teacher completes ->
// admin runs payout -> exports CSV -> marks paid. Local database only; needs `npm run seed` first.
// Usage: API=http://localhost:4000 node scripts/e2e-money-flow.js
require('dotenv').config();
const { pool } = require('../db');
const payfast = require('../services/payments/payfast');

const API = process.env.API || `http://localhost:${process.env.PORT || 4000}`;
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) {
  console.error('Refusing to run: DATABASE_URL is not a local database.');
  process.exit(1);
}

let failures = 0;
const check = (label, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${!ok && detail ? ` — ${JSON.stringify(detail)}` : ''}`);
  if (!ok) failures++;
};

async function call(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(form).toString();
  } else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${API}${path}`, { method, headers, body: payload });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data };
}

const login = async (email, password) => (await call('POST', '/api/auth/login', { body: { email, password } })).data.token;

async function main() {
  const parentToken = await login('nadia.parent@demo.taalimx.local', 'Demo1234!');
  const teacherToken = await login('aisha.teacher@demo.taalimx.local', 'Demo1234!');
  const adminToken = await login('admin@taalimx.com', process.env.ADMIN_INITIAL_PASSWORD || 'changeme123');
  check('demo logins work', parentToken && teacherToken && adminToken);

  const teacher = (await pool.query(`SELECT id, lesson_price FROM teachers WHERE email = 'aisha.teacher@demo.taalimx.local'`)).rows[0];
  const student = (await call('GET', '/api/students', { token: parentToken })).data[0];

  // A free slot within the teacher's hours (SA time), a few weeks out
  let start;
  for (let d = 21 + Math.floor(Math.random() * 30); !start && d < 120; d++) {
    const date = new Date(Date.now() + d * 24 * 3600e3).toISOString().slice(0, 10);
    const slots = (await call('GET', `/api/search/teachers/${teacher.id}/availability?date=${date}`, { token: parentToken })).data.slots || [];
    if (slots.length) start = new Date(slots[Math.floor(Math.random() * slots.length)].start);
  }
  const booked = await call('POST', '/api/classes', {
    token: parentToken,
    body: {
      teacherId: teacher.id, studentId: student.id, subject: 'Arabic',
      startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600e3).toISOString(),
      payment: 'prepay', // this flow tests PayFast checkout, not the saved card
      pricePerLesson: 1 // must be ignored
    }
  });
  check('parent can book a class', booked.status === 201, booked.data);
  const classId = booked.data.id;
  check('price comes from the teacher, not the client', Number(booked.data.price_per_lesson) === Number(teacher.lesson_price), booked.data);

  const early = await call('POST', `/api/classes/${classId}/complete`, { token: teacherToken });
  check('teacher cannot complete an unpaid class', early.status === 409, early.data);

  const checkout = await call('POST', '/api/checkout', { token: parentToken, body: { classId, provider: 'payfast' } });
  check('PayFast checkout returns a signed form', checkout.status === 200 && checkout.data.checkout?.type === 'form', checkout.data);
  const { fields } = checkout.data.checkout || {};

  // Simulate PayFast's ITN (requires PAYFAST_SKIP_VALIDATE=true on the API for local runs)
  const itn = {
    m_payment_id: fields.m_payment_id, pf_payment_id: `e2e${Date.now()}`, payment_status: 'COMPLETE',
    item_name: fields.item_name, amount_gross: fields.amount, amount_fee: '-4.00',
    amount_net: (Number(fields.amount) - 4).toFixed(2), merchant_id: fields.merchant_id
  };
  const forged = await call('POST', '/api/webhooks/payfast', { form: { ...itn, signature: 'deadbeef' } });
  check('forged ITN is rejected', forged.status === 400, forged.data);

  itn.signature = payfast.signature(Object.entries(itn), process.env.PAYFAST_PASSPHRASE);
  const notified = await call('POST', '/api/webhooks/payfast', { form: itn });
  check('signed ITN is accepted', notified.status === 200, notified.data);
  const replay = await call('POST', '/api/webhooks/payfast', { form: itn });
  check('replayed ITN is a no-op', replay.status === 200, replay.data);

  const status = await call('GET', `/api/checkout/status/${classId}`, { token: parentToken });
  check('payment completed and class confirmed', status.data.status === 'completed' && status.data.class_status === 'confirmed', status.data);

  const earning = (await pool.query('SELECT * FROM teacher_earnings WHERE class_id = $1', [classId])).rows[0];
  check('earning is held until the class is done', earning?.status === 'held', earning);
  check('earning is net of 10% commission',
    Number(earning?.net_amount) === Number((teacher.lesson_price * 0.9).toFixed(2)), earning);

  const notStarted = await call('POST', `/api/classes/${classId}/complete`, { token: teacherToken });
  check('cannot complete before the class starts', notStarted.status === 409, notStarted.data);

  // Fast-forward: pretend the class happened
  await pool.query(`UPDATE classes SET start_time = NOW() - INTERVAL '2 hours', end_time = NOW() - INTERVAL '1 hour' WHERE id = $1`, [classId]);
  // Both sides "attended" the online classroom (what the LiveKit webhook would record)
  await pool.query(
    `INSERT INTO class_attendance (class_id, user_id, role, joined_at, left_at)
     SELECT c.id, t.user_id, 'teacher', c.start_time, c.end_time FROM classes c JOIN teachers t ON t.id = c.teacher_id WHERE c.id = $1
     UNION ALL
     SELECT c.id, p.user_id, 'parent', c.start_time, c.end_time FROM classes c
       JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id WHERE c.id = $1`,
    [classId]
  );
  const before = await call('GET', '/api/teachers/wallet', { token: teacherToken });
  const completed = await call('POST', `/api/classes/${classId}/complete`, { token: teacherToken });
  check('teacher completes the class', completed.status === 200 && completed.data.earning?.status === 'available', completed.data);
  const after = await call('GET', '/api/teachers/wallet', { token: teacherToken });
  check('available balance grew by the net amount',
    Math.abs(Number(after.data.totals.available) - Number(before.data.totals.available) - Number(earning.net_amount)) < 0.001,
    { before: before.data.totals, after: after.data.totals });

  const run = await call('POST', '/api/admin/payouts/run', { token: adminToken, body: { teacherIds: [teacher.id] } });
  const payout = run.data.created?.[0];
  check('admin payout run creates an EFT payout', run.status === 200 && payout?.method === 'eft', run.data);

  const csv = await call('GET', '/api/admin/payouts/export', { token: adminToken });
  check('EFT export includes the payout', csv.status === 200 && String(csv.data).includes(`TAALIMX PAYOUT ${payout?.id}`));

  const paid = await call('POST', `/api/admin/payouts/${payout?.id}/mark-paid`, { token: adminToken, body: { reference: 'E2E-REF' } });
  check('admin marks the payout paid', paid.status === 200 && paid.data.status === 'paid', paid.data);
  const final = (await pool.query('SELECT status FROM teacher_earnings WHERE class_id = $1', [classId])).rows[0];
  check('earning ends as paid_out', final.status === 'paid_out', final);

  // Card on file: a parent with an unpaid after-class charge can't book until it's settled
  const zainabToken = await login('zainab.parent@demo.taalimx.local', 'Demo1234!');
  const zainabStudent = (await call('GET', '/api/students', { token: zainabToken })).data[0];
  const owed = await call('GET', '/api/payment-methods/outstanding', { token: zainabToken });
  check('outstanding charge is listed', owed.status === 200 && owed.data.items.length === 1, owed.data);
  const blocked = await call('POST', '/api/classes', {
    token: zainabToken,
    body: {
      teacherId: teacher.id, studentId: zainabStudent.id, subject: 'Arabic',
      startTime: new Date(start.getTime() + 7 * 24 * 3600e3).toISOString(),
      endTime: new Date(start.getTime() + 7 * 24 * 3600e3 + 3600e3).toISOString()
    }
  });
  check('booking is blocked while a charge is unpaid', blocked.status === 402 && blocked.data.code === 'OUTSTANDING_BALANCE', blocked.data);

  const leaked = await call('GET', `/api/search/teachers/${teacher.id}`, { token: parentToken });
  check('public teacher profile hides ID and bank details',
    leaked.status === 200 && !('id_number' in leaked.data) && !('bank_account_number' in leaked.data), Object.keys(leaked.data || {}));

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll money-flow checks passed');
  process.exitCode = failures ? 1 : 0;
}

main().catch((err) => { console.error(err); process.exitCode = 1; }).finally(() => pool.end());
