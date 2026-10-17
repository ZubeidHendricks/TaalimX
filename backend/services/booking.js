// Booking single classes and weekly series. Every booking takes a per-teacher lock and
// re-checks availability inside the transaction, so two parents can't take the same slot.
const { query, transaction } = require('../db');
const ledger = require('./ledger');
const billing = require('./billing');
const availability = require('./availability');
const notifications = require('./notifications');
const time = require('./time');

const fail = (status, error, code, extra) => Object.assign(new Error(error), { status, code, extra });

// Resolves and checks everything a parent booking needs. Throws errors with .status.
async function loadContext({ userId, parentId, teacherId, studentId }) {
  const teacher = (await query(
    `SELECT id, user_id, lesson_price, lesson_duration_minutes, timezone, currency FROM teachers WHERE id = $1 AND status = 'approved'`,
    [teacherId]
  )).rows[0];
  if (!teacher) throw fail(400, 'Teacher not found or not approved');

  if (!parentId) {
    const parent = (await query('SELECT id FROM parents WHERE user_id = $1', [userId])).rows[0];
    if (!parent) throw fail(404, 'Parent profile not found');
    parentId = parent.id;
  }

  const student = (await query('SELECT id FROM students WHERE id = $1 AND parent_id = $2', [studentId, parentId])).rows[0];
  if (!student) throw fail(403, 'Student not found or does not belong to you');

  const price = Number(teacher.lesson_price || (await ledger.getSetting('default_lesson_price', 150)));
  return { teacher, parentId, studentId, price, currency: teacher.currency, tz: teacher.timezone || time.DEFAULT_TZ };
}

async function assertNoDebt(parentId) {
  if (await billing.hasOutstandingDebt(parentId)) {
    throw fail(402, 'Please settle your unpaid lessons before booking a new class', 'OUTSTANDING_BALANCE');
  }
}

// Creates one class (+ pending pay-after payment when a card is used). card = payment method row or null.
async function bookClass(ctx, { subject, start, end, deliveryMode, card, seriesId = null }) {
  return transaction(async (client) => {
    await availability.lockTeacher(client, ctx.teacher.id);
    await availability.assertBookable(client, ctx.teacher.id, start, end);
    const classRow = (await client.query(
      `INSERT INTO classes (teacher_id, student_id, subject, start_time, end_time, price_per_lesson,
                            billing_mode, delivery_mode, status, series_id, currency)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [ctx.teacher.id, ctx.studentId, subject, start, end, ctx.price,
        card ? 'pay_after' : 'prepaid', deliveryMode, card ? 'confirmed' : 'scheduled', seriesId, ctx.currency]
    )).rows[0];
    const payment = card
      ? await billing.createPayAfterPayment(client, { classRow, parentId: ctx.parentId, method: card })
      : null;
    return { classRow, payment };
  });
}

// Classes starting soon get their card hold now instead of waiting for the scheduler.
async function placeHoldIfDue(created) {
  if (!created.payment) return;
  const hours = Number(await ledger.getSetting('hold_hours_before_class', 24));
  if (new Date(created.classRow.start_time) - Date.now() <= hours * 3600e3) {
    billing.placeHold(created.payment.id).catch(() => {});
  }
}

// ---------- Weekly series ----------

async function weeksAhead() {
  return Math.min(12, Math.max(1, Number(await ledger.getSetting('recurring_weeks_ahead', 4)) || 4));
}

// Books occurrences up to the horizon. Occurrences that clash are skipped and the parent told.
async function generateForSeries(seriesId) {
  // DATE columns as text: node-pg would turn them into local-midnight Date objects
  const s = (await query(
    `SELECT *, starts_on::text AS starts_on, ends_on::text AS ends_on, generated_until::text AS generated_until
     FROM class_series WHERE id = $1`, [seriesId]
  )).rows[0];
  if (!s || s.status !== 'active') return { created: 0, skipped: [] };

  const currency = (await query('SELECT currency FROM teachers WHERE id = $1', [s.teacher_id])).rows[0]?.currency;
  const card = await billing.getDefaultMethod(s.parent_id, currency);
  if (!card) {
    await query(`UPDATE class_series SET status = 'paused' WHERE id = $1`, [s.id]);
    const parentUser = (await query('SELECT user_id FROM parents WHERE id = $1', [s.parent_id])).rows[0];
    if (parentUser) {
      notifications.notify({
        userId: parentUser.user_id, type: 'series_paused', dedupeKey: `series-paused:${s.id}:${Date.now()}`,
        title: 'Weekly lessons paused', body: `Your weekly ${s.subject} lessons are paused because there's no saved card that can pay in ${currency}. Add a card to resume.`,
        link: '/parent/payment-methods', data: { seriesId: s.id, actionLabel: 'Add a card' }
      }).catch(() => {});
    }
    return { created: 0, skipped: [], paused: true };
  }
  // Owing money stops new lessons being added, but the series stays active
  if (await billing.hasOutstandingDebt(s.parent_id)) return { created: 0, skipped: [], blocked: 'OUTSTANDING_BALANCE' };

  let ctx;
  try {
    ctx = await loadContext({ parentId: s.parent_id, teacherId: s.teacher_id, studentId: s.student_id });
  } catch (error) {
    // Teacher no longer approved, or the student was removed
    await query(`UPDATE class_series SET status = 'paused' WHERE id = $1`, [s.id]);
    return { created: 0, skipped: [], paused: true };
  }

  const tz = s.timezone || time.DEFAULT_TZ;
  const startsOn = s.starts_on;
  const horizon = time.addDays(time.localDate(new Date(), tz), 7 * (await weeksAhead()));
  const last = s.ends_on && s.ends_on < horizon ? s.ends_on : horizon;
  const done = s.generated_until || null;
  const earliest = Date.now() + availability.MIN_NOTICE_MINUTES * 60e3;

  let created = 0;
  const skipped = [];
  let processedUntil = done;
  for (let d = startsOn; d <= last; d = time.addDays(d, 7)) {
    if (done && d <= done) continue;
    const start = time.zonedToUtc(d, s.start_minute, tz);
    const end = new Date(start.getTime() + s.duration_minutes * 60e3);
    processedUntil = d;
    if (start.getTime() < earliest) continue;
    try {
      const booked = await bookClass(ctx, {
        subject: s.subject, start, end, deliveryMode: s.delivery_mode, card, seriesId: s.id
      });
      await placeHoldIfDue(booked);
      created++;
    } catch (error) {
      if (error.code === '23505') continue; // occurrence already exists
      if (!error.status) throw error;
      skipped.push({ date: d, reason: error.message });
      await ledger.logActivity(null, {
        action: 'series_occurrence_skipped', entityType: 'class_series', entityId: s.id, details: { date: d, reason: error.message }
      });
    }
  }
  if (processedUntil !== done) {
    await query('UPDATE class_series SET generated_until = $2 WHERE id = $1', [s.id, processedUntil]);
  }
  if (skipped.length) {
    const parentUser = (await query('SELECT user_id FROM parents WHERE id = $1', [s.parent_id])).rows[0];
    if (parentUser) {
      notifications.notify({
        userId: parentUser.user_id, type: 'series_skipped', dedupeKey: `series-skip:${s.id}:${skipped.map(x => x.date).join(',')}`,
        title: 'A weekly lesson could not be booked',
        body: `Your teacher isn't available on ${skipped.map(x => x.date).join(', ')}. The rest of your weekly ${s.subject} lessons are booked.`,
        link: '/parent/classes', data: { seriesId: s.id }
      }).catch(() => {});
    }
  }
  return { created, skipped };
}

// Creates a weekly series on the parent's saved card. firstStart is the first lesson (ISO).
async function createSeries({ userId, teacherId, studentId, subject, firstStart, deliveryMode = 'online', weeks = null }) {
  const ctx = await loadContext({ userId, teacherId, studentId });
  await assertNoDebt(ctx.parentId);
  const card = await billing.getDefaultMethod(ctx.parentId, ctx.currency);
  if (!card) throw fail(400, `Weekly lessons are charged to a saved card that can pay in ${ctx.currency}. Add a card first.`, 'NO_SAVED_CARD');

  const start = new Date(firstStart);
  if (start.getTime() < Date.now() + availability.MIN_NOTICE_MINUTES * 60e3) {
    throw fail(400, 'The first lesson must be at least an hour from now');
  }
  const duration = ctx.teacher.lesson_duration_minutes || 60;
  const end = new Date(start.getTime() + duration * 60e3);
  // The first lesson must be free; later clashes are skipped individually
  await availability.assertBookable({ query }, ctx.teacher.id, start, end);

  const startsOn = time.localDate(start, ctx.tz);
  const endsOn = weeks ? time.addDays(startsOn, 7 * (weeks - 1)) : null;
  const series = (await query(
    `INSERT INTO class_series (parent_id, student_id, teacher_id, subject, delivery_mode, weekday, start_minute,
                               duration_minutes, timezone, starts_on, ends_on, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *`,
    [ctx.parentId, ctx.studentId, ctx.teacher.id, subject, deliveryMode, time.weekdayOf(startsOn),
      time.localMinute(start, ctx.tz), duration, ctx.tz, startsOn, endsOn, ctx.currency]
  )).rows[0];

  const result = await generateForSeries(series.id);
  if (result.created === 0) {
    await query(`UPDATE class_series SET status = 'cancelled', cancelled_at = NOW() WHERE id = $1`, [series.id]);
    throw fail(409, result.skipped[0]?.reason || 'Could not book the first lesson', 'SLOT_TAKEN');
  }
  notifications.seriesBooked(series.id, { count: result.created });
  return { series: (await query('SELECT * FROM class_series WHERE id = $1', [series.id])).rows[0], ...result, savedCard: { brand: card.brand, last4: card.last4 } };
}

// Stops a series and cancels its future lessons (their card holds are released).
async function cancelSeries(seriesId, { parentId, reason, byUserId }) {
  const cancelledIds = await transaction(async (client) => {
    const s = (await client.query(
      `UPDATE class_series SET status = 'cancelled', cancelled_at = NOW()
       WHERE id = $1 AND parent_id = $2 AND status <> 'cancelled' RETURNING id`, [seriesId, parentId]
    )).rows[0];
    if (!s) return null;
    const rows = (await client.query(
      `UPDATE classes SET status = 'cancelled', cancelled_at = NOW(), cancellation_reason = $2
       WHERE series_id = $1 AND status IN ('scheduled', 'confirmed') AND start_time > NOW() RETURNING id`,
      [seriesId, reason || 'Weekly lessons stopped']
    )).rows;
    await ledger.logActivity(client, {
      userId: byUserId, action: 'series_cancelled', entityType: 'class_series', entityId: seriesId,
      details: { cancelledClasses: rows.length }
    });
    return rows.map(r => r.id);
  });
  if (!cancelledIds) return null;
  for (const id of cancelledIds) await billing.releaseForCancelledClass(id);
  const info = (await query(
    `SELECT cs.subject, t.user_id AS teacher_user_id, st.first_name AS student_name
     FROM class_series cs JOIN teachers t ON t.id = cs.teacher_id JOIN students st ON st.id = cs.student_id WHERE cs.id = $1`,
    [seriesId]
  )).rows[0];
  if (info) {
    notifications.notify({
      userId: info.teacher_user_id, type: 'series_cancelled', dedupeKey: `series-cancel:${seriesId}`,
      title: 'Weekly lessons stopped',
      body: `${info.student_name}'s weekly ${info.subject} lessons have stopped. ${cancelledIds.length} upcoming lesson(s) were removed from your calendar.`,
      link: '/teacher/classes', data: { seriesId }
    }).catch(() => {});
  }
  return { cancelledClasses: cancelledIds.length };
}

async function setSeriesStatus(seriesId, parentId, status) {
  const row = (await query(
    `UPDATE class_series SET status = $3 WHERE id = $1 AND parent_id = $2 AND status IN ('active', 'paused') RETURNING *`,
    [seriesId, parentId, status]
  )).rows[0];
  if (row && status === 'active') await generateForSeries(row.id);
  return row;
}

// Scheduler: keep every active series booked up to the horizon.
async function extendAllSeries() {
  const rows = (await query(`SELECT id FROM class_series WHERE status = 'active'`)).rows;
  for (const { id } of rows) {
    await generateForSeries(id).catch(err => console.error(`Series ${id} generation failed:`, err.message));
  }
  return rows.length;
}

module.exports = {
  loadContext, assertNoDebt, bookClass, placeHoldIfDue, createSeries, cancelSeries, setSeriesStatus,
  generateForSeries, extendAllSeries
};
