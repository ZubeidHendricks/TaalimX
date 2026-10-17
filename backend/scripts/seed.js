#!/usr/bin/env node
// Seeds demo teachers, parents, students, classes, payments and payouts.
// Local databases only. Usage: npm run seed   (re-run safe: skips if demo data exists)
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool, transaction } = require('../db');
const ledger = require('../services/ledger');

const DEMO_DOMAIN = 'demo.taalimx.local';
const DEMO_PASSWORD = 'Demo1234!';

if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) {
  console.error('Refusing to seed: DATABASE_URL is not a local database.');
  process.exit(1);
}

const teachers = [
  { first: 'Yusuf', last: 'Abrahams', price: 180, subjects: ['Quran Recitation', 'Tajweed'], status: 'approved',
    bio: 'Hafiz with 12 years of experience teaching Tajweed to children aged 6-14.', bank: true },
  { first: 'Aisha', last: 'Davids', price: 150, subjects: ['Arabic', 'Islamic Studies'], status: 'approved',
    bio: 'Arabic language teacher; patient, structured lessons for beginners.', bank: true },
  { first: 'Ibrahim', last: 'Moosa', price: 200, subjects: ['Hifz', 'Quran Recitation'], status: 'approved',
    bio: 'Specialises in Hifz programmes with weekly revision plans.', bank: true },
  { first: 'Fatima', last: 'Jacobs', price: 140, subjects: ['Islamic Studies', 'Seerah'], status: 'approved',
    bio: 'Makes Seerah and Fiqh engaging for young learners.', bank: false },
  { first: 'Zaid', last: 'Hendricks', price: null, subjects: ['Tajweed'], status: 'interviewed', bio: null, bank: false },
  { first: 'Maryam', last: 'Petersen', price: null, subjects: ['Arabic'], status: 'pending', bio: null, bank: false },
  { first: 'Hamza', last: 'Isaacs', price: null, subjects: ['Quran Recitation'], status: 'pending', bio: null, bank: false }
];

const parents = [
  { first: 'Nadia', last: 'Salie', kids: [['Adam', 9, 'beginner'], ['Layla', 12, 'intermediate']] },
  { first: 'Riyaad', last: 'Gamieldien', kids: [['Yahya', 7, 'beginner']] },
  { first: 'Zainab', last: 'Ebrahim', kids: [['Safiya', 11, 'advanced'], ['Musa', 8, 'beginner'], ['Huda', 14, 'expert']] },
  { first: 'Tariq', last: 'Kader', kids: [['Ilyas', 10, 'intermediate']] },
  { first: 'Shireen', last: 'Adams', kids: [] } // signed up, has not finished onboarding
];

const daysFromNow = (d, hour = 16) => {
  const date = new Date();
  date.setDate(date.getDate() + d);
  date.setHours(hour, 0, 0, 0);
  return date;
};

async function seed() {
  const existing = await pool.query('SELECT COUNT(*)::int AS n FROM users WHERE email LIKE $1', [`%@${DEMO_DOMAIN}`]);
  if (existing.rows[0].n > 0) {
    console.log('Demo data already present — checking the global examples only.');
    return;
  }

  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const rate = await ledger.getCommissionRate();

  await transaction(async (client) => {
    const teacherIds = [];
    for (const [i, t] of teachers.entries()) {
      const email = `${t.first.toLowerCase()}.teacher@${DEMO_DOMAIN}`;
      const user = await client.query(
        `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'teacher') RETURNING id`, [email, hash]);
      const row = await client.query(
        `INSERT INTO teachers (user_id, first_name, last_name, id_number, phone_number, email, status,
            lesson_price, bio, subjects, police_clearance_number, police_clearance_expiry,
            bank_name, bank_account_holder, bank_account_number, bank_branch_code, bank_account_type)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`,
        [user.rows[0].id, t.first, t.last, `90010150${String(i).padStart(2, '0')}087`, `07210000${i}${i}`, email, t.status,
          t.price, t.bio, t.subjects, `PCC-DEMO-${i}`, daysFromNow(365),
          t.bank ? 'FNB' : null, t.bank ? `${t.first} ${t.last}` : null, t.bank ? `62${String(1000000 + i)}` : null,
          t.bank ? '250655' : null, t.bank ? 'cheque' : null]
      );
      teacherIds.push(row.rows[0].id);
      await client.query(
        `INSERT INTO teacher_qualifications (teacher_id, institution, qualification, year_completed)
         VALUES ($1, 'Darul Uloom Zakariyya', 'Alim Course', $2)`, [row.rows[0].id, 2008 + i]);
      if (t.status !== 'pending') {
        await client.query(
          `INSERT INTO teacher_interviews (teacher_id, interview_date, status, rating, notes)
           VALUES ($1, $2, 'completed', $3, 'Demo interview')`, [row.rows[0].id, daysFromNow(-60 + i), 4 + (i % 2)]);
      }
    }
    // Upcoming interview for a pending applicant
    await client.query(
      `INSERT INTO teacher_interviews (teacher_id, interview_date, status) VALUES ($1, $2, 'scheduled')`,
      [teacherIds[5], daysFromNow(3, 10)]);

    const students = [];
    for (const p of parents) {
      const email = `${p.first.toLowerCase()}.parent@${DEMO_DOMAIN}`;
      const user = await client.query(
        `INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'parent') RETURNING id`, [email, hash]);
      const parent = await client.query(
        `INSERT INTO parents (user_id, first_name, last_name, phone_number, email, address, onboarding_completed_at)
         VALUES ($1, $2, $3, '0825550000', $4, 'Cape Town', $5) RETURNING id`,
        [user.rows[0].id, p.first, p.last, email, p.kids.length ? new Date() : null]);
      for (const [name, age, level] of p.kids) {
        const dob = new Date();
        dob.setFullYear(dob.getFullYear() - age);
        const s = await client.query(
          `INSERT INTO students (parent_id, first_name, last_name, date_of_birth, grade, arabic_recitation_level)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [parent.rows[0].id, name, p.last, dob, `Grade ${Math.max(age - 6, 1)}`, level]);
        students.push({ id: s.rows[0].id, parentId: parent.rows[0].id });
      }
    }

    const approved = teacherIds.slice(0, 4);
    const providers = ['payfast', 'stripe', 'paypal'];
    // [dayOffset, outcome]
    const plan = [
      [-28, 'completed'], [-21, 'completed'], [-14, 'completed'], [-10, 'completed'], [-7, 'completed'],
      [-5, 'completed'], [-3, 'completed'], [-1, 'awaiting_completion'], [0, 'awaiting_completion'],
      [2, 'confirmed'], [4, 'confirmed'], [6, 'scheduled'], [8, 'scheduled'], [-12, 'cancelled'], [5, 'cancelled_paid']
    ];

    let n = 0;
    for (const [offset, outcome] of plan) {
      for (let k = 0; k < 2; k++) {
        const teacherId = approved[(n + k) % approved.length];
        const student = students[(n * 2 + k) % students.length];
        const t = teachers[teacherIds.indexOf(teacherId)];
        const start = daysFromNow(offset, 15 + k * 2);
        const end = new Date(start.getTime() + 60 * 60 * 1000);
        const subject = t.subjects[(n + k) % t.subjects.length];
        const cls = await client.query(
          `INSERT INTO classes (teacher_id, student_id, subject, start_time, end_time, price_per_lesson, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'scheduled') RETURNING id`,
          [teacherId, student.id, subject, start, end, t.price]);
        const classId = cls.rows[0].id;

        if (outcome === 'cancelled') {
          await client.query(`UPDATE classes SET status = 'cancelled', cancelled_at = NOW(), cancellation_reason = 'Family travelling' WHERE id = $1`, [classId]);
          continue;
        }
        if (outcome === 'scheduled') continue;

        const split = ledger.computeSplit(t.price, rate);
        const provider = providers[(n + k) % providers.length];
        const payment = await client.query(
          `INSERT INTO payments (class_id, teacher_id, parent_id, amount, currency, payment_method, status,
                                 commission_rate, platform_fee, teacher_amount, provider_reference)
           VALUES ($1, $2, $3, $4, 'ZAR', $5, 'pending', $6, $7, $8, $9) RETURNING id`,
          [classId, teacherId, student.parentId, split.grossAmount, provider, rate, split.platformFee,
            split.teacherAmount, `demo_${provider}_${classId}`]);
        await ledger.markPaymentCompleted(client, payment.rows[0].id, { amountPaid: split.grossAmount });
        await client.query('UPDATE payments SET payment_date = $2 WHERE id = $1',
          [payment.rows[0].id, daysFromNow(Math.min(offset, 0) - 2)]);

        if (outcome === 'completed') {
          await client.query(`UPDATE classes SET status = 'completed', completed_at = $2 WHERE id = $1`, [classId, end]);
          await ledger.releaseEarningForClass(client, classId, null);
        } else if (outcome === 'cancelled_paid') {
          await client.query(`UPDATE classes SET status = 'cancelled', cancelled_at = NOW(), cancellation_reason = 'Child unwell' WHERE id = $1`, [classId]);
          await ledger.reverseEarningForClass(client, classId, null, 'Child unwell');
        }
      }
      n++;
    }

    // Attendance evidence for completed classes (as if both joined the LiveKit room)
    await client.query(
      `INSERT INTO class_attendance (class_id, user_id, role, joined_at, left_at)
       SELECT c.id, t.user_id, 'teacher', c.start_time - INTERVAL '3 minutes', c.end_time
         FROM classes c JOIN teachers t ON t.id = c.teacher_id WHERE c.status = 'completed'
       UNION ALL
       SELECT c.id, p.user_id, 'parent', c.start_time, c.end_time - INTERVAL '2 minutes'
         FROM classes c JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id
         WHERE c.status = 'completed'`
    );

    // Card on file (pay after class) for Zainab: one upcoming class, one failed charge to settle
    const zainab = (await client.query(
      `SELECT p.id FROM parents p JOIN users u ON u.id = p.user_id WHERE u.email = $1`,
      [`zainab.parent@${DEMO_DOMAIN}`])).rows[0];
    const card = (await client.query(
      `INSERT INTO payment_methods (parent_id, provider, provider_token, brand, last4, exp_month, exp_year, is_default, status)
       VALUES ($1, 'payfast', 'demo-token-not-chargeable', 'Visa', '4242', 12, 2029, TRUE, 'active') RETURNING *`,
      [zainab.id])).rows[0];
    const zainabStudent = students.find(st => st.parentId === zainab.id);
    for (const [offset, status, paymentStatus] of [[3, 'confirmed', 'pending'], [-2, 'completed', 'failed']]) {
      const start = daysFromNow(offset, 17);
      const cls = (await client.query(
        `INSERT INTO classes (teacher_id, student_id, subject, start_time, end_time, price_per_lesson,
                              status, billing_mode, completed_at)
         VALUES ($1, $2, 'Tajweed', $3, $4, $5, $6, 'pay_after', $7) RETURNING *`,
        [approved[0], zainabStudent.id, start, new Date(start.getTime() + 3600e3), teachers[0].price, status,
          status === 'completed' ? new Date(start.getTime() + 3600e3) : null])).rows[0];
      const split = ledger.computeSplit(cls.price_per_lesson, rate);
      await client.query(
        `INSERT INTO payments (class_id, teacher_id, parent_id, amount, currency, payment_method, status,
                               commission_rate, platform_fee, teacher_amount, payment_method_id,
                               charge_attempts, last_charge_error, next_charge_attempt_at)
         VALUES ($1, $2, $3, $4, 'ZAR', 'payfast', $5, $6, $7, $8, $9, $10, $11, $12)`,
        [cls.id, cls.teacher_id, zainab.id, split.grossAmount, paymentStatus, rate, split.platformFee,
          split.teacherAmount, card.id, paymentStatus === 'failed' ? 1 : 0,
          paymentStatus === 'failed' ? 'Card declined: insufficient funds (demo)' : null,
          null]);
    }

    // One historical EFT payout already paid, so payout history isn't empty
    const payout = await ledger.createPayoutForTeacher(client, approved[0], { method: 'eft', createdBy: null });
    if (payout) await ledger.markPayoutPaid(client, payout.id, { reference: 'FNB-DEMO-0001' });

    // Demo accounts count as verified
    await client.query(`UPDATE users SET email_verified_at = NOW() WHERE email LIKE $1`, [`%@${DEMO_DOMAIN}`]);

    // Weekly hours in each teacher's timezone (these demo teachers are in South Africa). Minutes since midnight.
    const hours = [
      [[1, 2, 3, 4, 5], 15 * 60, 19 * 60], [[6], 9 * 60, 13 * 60]
    ];
    for (const [i, teacherId] of approved.entries()) {
      const plan = i === 1 ? [[[0, 1, 2, 3, 4], 16 * 60, 20 * 60]] : hours;
      for (const [days, start, end] of plan) {
        for (const weekday of days) {
          await client.query(
            'INSERT INTO teacher_availability (teacher_id, weekday, start_minute, end_minute) VALUES ($1, $2, $3, $4)',
            [teacherId, weekday, start, end]);
        }
      }
    }

    // Nadia saves a card too, so she can book weekly lessons
    const nadia = (await client.query(
      `SELECT p.id FROM parents p JOIN users u ON u.id = p.user_id WHERE u.email = $1`,
      [`nadia.parent@${DEMO_DOMAIN}`])).rows[0];
    await client.query(
      `INSERT INTO payment_methods (parent_id, provider, provider_token, brand, last4, exp_month, exp_year, is_default, status)
       VALUES ($1, 'payfast', 'demo-token-not-chargeable', 'Mastercard', '5100', 8, 2030, TRUE, 'active')`, [nadia.id]);
  });

  // Weekly Arabic for Adam with Aisha, Mondays 18:00 her time (books the next 4 weeks)
  const booking = require('../services/booking');
  const time = require('../services/time');
  const nadiaUser = (await pool.query('SELECT id FROM users WHERE email = $1', [`nadia.parent@${DEMO_DOMAIN}`])).rows[0];
  const adam = (await pool.query(
    `SELECT s.id FROM students s JOIN parents p ON p.id = s.parent_id WHERE p.user_id = $1 AND s.first_name = 'Adam'`,
    [nadiaUser.id])).rows[0];
  const aisha = (await pool.query(`SELECT id FROM teachers WHERE email = $1`, [`aisha.teacher@${DEMO_DOMAIN}`])).rows[0];
  let day = time.addDays(time.localDate(new Date()), 2);
  while (time.weekdayOf(day) !== 1) day = time.addDays(day, 1);
  try {
    const series = await booking.createSeries({
      userId: nadiaUser.id, teacherId: aisha.id, studentId: adam.id, subject: 'Arabic',
      firstStart: time.zonedToUtc(day, 18 * 60).toISOString(), deliveryMode: 'online'
    });
    console.log(`  Weekly series booked: ${series.created} lessons`);
  } catch (error) {
    console.log(`  (Skipped weekly series: ${error.message})`);
  }

  console.log('Demo data seeded.');
  console.log(`  Password for every demo account: ${DEMO_PASSWORD}`);
  console.log(`  Teacher:  yusuf.teacher@${DEMO_DOMAIN}`);
  console.log(`  Parent:   nadia.parent@${DEMO_DOMAIN}  (onboarding not done: shireen.parent@${DEMO_DOMAIN})`);
  console.log(`  Parent with a saved card and an unpaid lesson: zainab.parent@${DEMO_DOMAIN}`);
  console.log('  Admin:    admin@taalimx.com');
}

// A teacher in Cairo who prices in US dollars, and a family in Sydney who books her.
// Shows lessons appearing in each person's own time (Egypt and Australia both have DST,
// in opposite seasons). Re-run safe: added on its own if the rest of the demo data exists.
async function seedGlobalExamples() {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const teacherEmail = `omar.teacher@${DEMO_DOMAIN}`;
  const parentEmail = `mariam.parent@${DEMO_DOMAIN}`;
  const exists = await pool.query('SELECT 1 FROM users WHERE email = $1', [teacherEmail]);
  if (exists.rows.length) return;

  await transaction(async (client) => {
    const tUser = await client.query(
      `INSERT INTO users (email, password_hash, role, timezone, email_verified_at)
       VALUES ($1, $2, 'teacher', 'Africa/Cairo', NOW()) RETURNING id`, [teacherEmail, hash]);
    const teacher = await client.query(
      `INSERT INTO teachers (user_id, first_name, last_name, id_number, phone_number, email, status, lesson_price,
          currency, timezone, bio, subjects, bank_name, bank_account_holder, bank_account_number, bank_country, bank_swift)
       VALUES ($1, 'Omar', 'Farouk', 'EG-DEMO-0001', '+201001234567', $2, 'approved', 25, 'USD', 'Africa/Cairo',
          'Al-Azhar graduate teaching Tajweed and Arabic online to children around the world.',
          ARRAY['Tajweed', 'Arabic', 'Quran Recitation'], 'CIB Egypt', 'Omar Farouk',
          'EG380019000500000000263180002', 'EG', 'CIBEEGCX')
       RETURNING id`, [tUser.rows[0].id, teacherEmail]);
    const teacherId = teacher.rows[0].id;
    await client.query(
      `INSERT INTO teacher_qualifications (teacher_id, institution, qualification, year_completed)
       VALUES ($1, 'Al-Azhar University', 'Ijazah in Hafs an Asim', 2014)`, [teacherId]);
    // Sunday–Thursday, 16:00–21:00 Cairo time
    for (const weekday of [0, 1, 2, 3, 4]) {
      await client.query(
        'INSERT INTO teacher_availability (teacher_id, weekday, start_minute, end_minute) VALUES ($1, $2, $3, $4)',
        [teacherId, weekday, 16 * 60, 21 * 60]);
    }

    const pUser = await client.query(
      `INSERT INTO users (email, password_hash, role, timezone, email_verified_at)
       VALUES ($1, $2, 'parent', 'Australia/Sydney', NOW()) RETURNING id`, [parentEmail, hash]);
    const parent = await client.query(
      `INSERT INTO parents (user_id, first_name, last_name, phone_number, email, address, onboarding_completed_at)
       VALUES ($1, 'Mariam', 'Haddad', '+61412345678', $2, 'Sydney', NOW()) RETURNING id`, [pUser.rows[0].id, parentEmail]);
    const dob = new Date();
    dob.setFullYear(dob.getFullYear() - 10);
    await client.query(
      `INSERT INTO students (parent_id, first_name, last_name, date_of_birth, grade, arabic_recitation_level)
       VALUES ($1, 'Yusra', 'Haddad', $2, 'Year 4', 'beginner')`, [parent.rows[0].id, dob]);
    // Stripe card (Stripe can charge USD; PayFast cards are rand-only). Not chargeable without Stripe test keys.
    await client.query(
      `INSERT INTO payment_methods (parent_id, provider, provider_token, brand, last4, exp_month, exp_year, is_default, status)
       VALUES ($1, 'stripe', 'pm_card_visa', 'Visa', '4242', 12, 2030, TRUE, 'active')`, [parent.rows[0].id]);
  });
  console.log(`  Global demo: teacher ${teacherEmail} (Cairo, USD) and parent ${parentEmail} (Sydney)`);
}

seed()
  .then(seedGlobalExamples)
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
