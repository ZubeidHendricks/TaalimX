// Notifications: one outbox row per channel (in_app / email / WhatsApp), delivered by a
// scheduler with retries. Event helpers below are fire-and-forget: they never throw into
// the request that triggered them.
const { query, pool } = require('../db');
const email = require('./email');
const whatsapp = require('./whatsapp');
const time = require('./time');
const money = require('./money');

const NOTIFY_LOCK_ID = 7461002;
const MAX_ATTEMPTS = 5;
const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:3001').replace(/\/$/, '');

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Preferences ----------

const DEFAULT_PREFS = { email_enabled: true, whatsapp_enabled: false, whatsapp_number: null, reminders_enabled: true };

async function getPreferences(userId) {
  const row = (await query('SELECT * FROM notification_preferences WHERE user_id = $1', [userId])).rows[0];
  return { ...DEFAULT_PREFS, ...(row || {}) };
}

async function setPreferences(userId, prefs) {
  const current = await getPreferences(userId);
  const next = { ...current, ...prefs };
  const result = await query(
    `INSERT INTO notification_preferences (user_id, email_enabled, whatsapp_enabled, whatsapp_number, reminders_enabled)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id) DO UPDATE SET email_enabled = $2, whatsapp_enabled = $3, whatsapp_number = $4, reminders_enabled = $5
     RETURNING *`,
    [userId, next.email_enabled, next.whatsapp_enabled, next.whatsapp_number, next.reminders_enabled]
  );
  return result.rows[0];
}

const publicPreferences = (p) => ({
  emailEnabled: p.email_enabled, whatsappEnabled: p.whatsapp_enabled, whatsappNumber: p.whatsapp_number,
  remindersEnabled: p.reminders_enabled, whatsappAvailable: whatsapp.isConfigured()
});

// ---------- Core ----------

// Queues a notification. `transactional` messages (password reset, verification) go by
// email regardless of preferences and never appear in the in-app inbox.
async function notify({ userId, type, title, body, link = null, data = {}, dedupeKey = null, sendAfter = null,
  transactional = false, reminder = false }) {
  const prefs = await getPreferences(userId);
  if (reminder && !prefs.reminders_enabled) return;
  const channels = [];
  if (!transactional) channels.push('in_app');
  if (transactional || prefs.email_enabled) channels.push('email');
  if (!transactional && prefs.whatsapp_enabled && prefs.whatsapp_number) channels.push('whatsapp');

  for (const channel of channels) {
    await query(
      `INSERT INTO notifications (user_id, channel, type, title, body, link, data, status, sent_at, dedupe_key, send_after)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, COALESCE($11, NOW()))
       ON CONFLICT (dedupe_key, channel) WHERE dedupe_key IS NOT NULL DO NOTHING`,
      [userId, channel, type, title, body, link, JSON.stringify(data),
        channel === 'in_app' ? 'sent' : 'pending', channel === 'in_app' ? new Date() : null, dedupeKey, sendAfter]
    );
  }
}

const safe = (fn) => (...args) => fn(...args).catch(err => console.error(`Notification error (${fn.name}):`, err.message));

function renderEmail(n) {
  const url = n.link ? (/^https?:/.test(n.link) ? n.link : `${frontendUrl()}${n.link}`) : null;
  const action = n.data?.actionLabel || 'Open TaalimX';
  const html = `<!doctype html><html><body style="margin:0;background:#f4f1ea;font-family:-apple-system,Segoe UI,Roboto,sans-serif;color:#1f2a24">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:32px">
<tr><td style="font-size:14px;font-weight:700;color:#0f766e;letter-spacing:.04em">TAALIMX</td></tr>
<tr><td style="padding-top:16px;font-size:22px;font-weight:700;line-height:1.3">${escapeHtml(n.title)}</td></tr>
<tr><td style="padding-top:12px;font-size:16px;line-height:1.6;white-space:pre-line">${escapeHtml(n.body)}</td></tr>
${url ? `<tr><td style="padding-top:24px"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">${escapeHtml(action)}</a></td></tr>` : ''}
<tr><td style="padding-top:28px;font-size:12px;color:#6b7280">You're receiving this because you have a TaalimX account. Manage notifications in your account settings.</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${n.title}\n\n${n.body}${url ? `\n\n${action}: ${url}` : ''}`;
  return { subject: n.title, html, text };
}

async function deliver(n) {
  if (n.channel === 'email') {
    if (!email.isConfigured()) {
      // Dev convenience: print the message (incl. reset/verify links) instead of sending it
      if (process.env.NODE_ENV !== 'production') {
        const { text } = renderEmail(n);
        console.log(`\n[email -> ${n.to}] ${text}\n`);
      }
      return { skipped: 'SMTP not configured' };
    }
    await email.sendMail({ to: n.to, ...renderEmail(n) });
    return {};
  }
  if (n.channel === 'whatsapp') {
    if (!whatsapp.isConfigured()) return { skipped: 'WhatsApp not configured' };
    if (!n.whatsapp_number) return { skipped: 'No WhatsApp number' };
    await whatsapp.sendTemplate({ to: n.whatsapp_number, title: n.title, body: n.body });
    return {};
  }
  return {};
}

// Sends due outbox rows. Safe to run on several instances (SKIP LOCKED).
async function dispatch(limit = 50) {
  const client = await pool.connect();
  let processed = 0;
  try {
    await client.query('BEGIN');
    const due = (await client.query(
      `SELECT n.*, u.email AS "to", np.whatsapp_number
       FROM notifications n
       JOIN users u ON u.id = n.user_id
       LEFT JOIN notification_preferences np ON np.user_id = n.user_id
       WHERE n.status = 'pending' AND n.send_after <= NOW()
       ORDER BY n.send_after LIMIT $1 FOR UPDATE OF n SKIP LOCKED`,
      [limit]
    )).rows;
    for (const n of due) {
      try {
        const result = await deliver(n);
        await client.query(
          `UPDATE notifications SET status = $2, sent_at = NOW(), attempts = attempts + 1, last_error = $3 WHERE id = $1`,
          [n.id, result.skipped ? 'skipped' : 'sent', result.skipped || null]
        );
      } catch (error) {
        const attempts = n.attempts + 1;
        await client.query(
          `UPDATE notifications SET attempts = $2, last_error = $3, status = $4,
                  send_after = NOW() + ($5 || ' minutes')::interval WHERE id = $1`,
          [n.id, attempts, error.message.slice(0, 500), attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', String(5 * 2 ** attempts)]
        );
      }
      processed++;
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return processed;
}

// ---------- Event helpers ----------

async function classParties(classId) {
  const row = (await query(
    `SELECT c.*, t.user_id AS teacher_user_id, t.first_name AS teacher_first_name, t.last_name AS teacher_last_name,
            t.timezone AS teacher_timezone, tu.timezone AS teacher_user_timezone, pu.timezone AS parent_timezone,
            p.user_id AS parent_user_id, p.first_name AS parent_first_name,
            s.first_name AS student_first_name, s.last_name AS student_last_name
     FROM classes c
     JOIN teachers t ON t.id = c.teacher_id
     JOIN students s ON s.id = c.student_id
     JOIN parents p ON p.id = s.parent_id
     JOIN users tu ON tu.id = t.user_id
     JOIN users pu ON pu.id = p.user_id
     WHERE c.id = $1`, [classId]
  )).rows[0];
  if (!row) return null;
  return {
    ...row,
    // Each person reads the time in their own timezone
    teacherWhen: time.formatForHumans(row.start_time, row.teacher_timezone || row.teacher_user_timezone || time.DEFAULT_TZ),
    parentWhen: time.formatForHumans(row.start_time, row.parent_timezone || row.teacher_timezone || time.DEFAULT_TZ),
    teacherName: `${row.teacher_first_name} ${row.teacher_last_name}`,
    studentName: row.student_first_name
  };
}

const classBooked = safe(async function classBooked(classId) {
  const c = await classParties(classId);
  if (!c) return;
  await notify({
    userId: c.teacher_user_id, type: 'class_booked', dedupeKey: `booked:${classId}:t`,
    title: 'New class booked',
    body: `${c.studentName} booked ${c.subject} with you on ${c.teacherWhen}.`,
    link: '/teacher/classes', data: { classId }
  });
  await notify({
    userId: c.parent_user_id, type: 'class_booked', dedupeKey: `booked:${classId}:p`,
    title: c.status === 'confirmed' ? 'Your class is booked' : 'Finish paying to confirm your class',
    body: c.status === 'confirmed'
      ? `${c.subject} with ${c.teacherName} for ${c.studentName} on ${c.parentWhen}.${c.billing_mode === 'pay_after' ? ' Your saved card is charged after the lesson.' : ''}`
      : `${c.subject} with ${c.teacherName} on ${c.parentWhen} is reserved until you pay.`,
    link: '/parent/classes', data: { classId, actionLabel: 'View class' }
  });
});

const seriesBooked = safe(async function seriesBooked(seriesId, { count }) {
  const s = (await query(
    `SELECT cs.*, t.user_id AS teacher_user_id, t.first_name || ' ' || t.last_name AS teacher_name,
            p.user_id AS parent_user_id, st.first_name AS student_name
     FROM class_series cs JOIN teachers t ON t.id = cs.teacher_id JOIN parents p ON p.id = cs.parent_id
     JOIN students st ON st.id = cs.student_id WHERE cs.id = $1`, [seriesId]
  )).rows[0];
  if (!s) return;
  const day = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][s.weekday];
  const at = `${day}s at ${time.toHHMM(s.start_minute)}`;
  await notify({
    userId: s.teacher_user_id, type: 'series_booked', dedupeKey: `series:${seriesId}:t`,
    title: 'New weekly student',
    body: `${s.student_name} booked weekly ${s.subject} lessons with you, ${at}. ${count} lessons are in your calendar.`,
    link: '/teacher/classes', data: { seriesId }
  });
  await notify({
    userId: s.parent_user_id, type: 'series_booked', dedupeKey: `series:${seriesId}:p`,
    title: 'Weekly lessons booked',
    body: `${s.subject} with ${s.teacher_name} for ${s.student_name}, ${at}. Each lesson is charged to your saved card after it happens.`,
    link: '/parent/classes', data: { seriesId, actionLabel: 'View schedule' }
  });
});

const classCancelled = safe(async function classCancelled(classId, { by }) {
  const c = await classParties(classId);
  if (!c) return;
  const reason = c.cancellation_reason ? ` Reason: ${c.cancellation_reason}` : '';
  if (by !== 'teacher') {
    await notify({
      userId: c.teacher_user_id, type: 'class_cancelled', dedupeKey: `cancel:${classId}:t`,
      title: 'Class cancelled', body: `${c.subject} with ${c.studentName} on ${c.teacherWhen} was cancelled.${reason}`,
      link: '/teacher/classes', data: { classId }
    });
  }
  if (by !== 'parent') {
    await notify({
      userId: c.parent_user_id, type: 'class_cancelled', dedupeKey: `cancel:${classId}:p`,
      title: 'Class cancelled', body: `${c.subject} with ${c.teacherName} on ${c.parentWhen} was cancelled.${reason}`,
      link: '/parent/classes', data: { classId }
    });
  }
});

const classCompleted = safe(async function classCompleted(classId, { charge } = {}) {
  const c = await classParties(classId);
  if (!c) return;
  const paid = !charge || charge.status === 'completed';
  await notify({
    userId: c.parent_user_id, type: 'class_completed', dedupeKey: `done:${classId}:p`,
    title: paid ? 'Lesson complete' : 'Lesson complete, payment needed',
    body: paid
      ? `${c.studentName} finished ${c.subject} with ${c.teacherName}.${c.billing_mode === 'pay_after' ? ` ${money.format(c.price_per_lesson, c.currency)} was charged to your card.` : ''}`
      : `${c.studentName} finished ${c.subject} with ${c.teacherName}, but we couldn't charge your card. Please update your card so ${c.teacher_first_name} can be paid.`,
    link: paid ? '/parent/classes' : '/parent/payment-methods',
    data: { classId, actionLabel: paid ? 'View classes' : 'Update card' }
  });
});

const chargeFailed = safe(async function chargeFailed(paymentId, { attempt, final }) {
  const p = (await query(
    `SELECT p.amount, p.currency, p.class_id, par.user_id FROM payments p JOIN parents par ON par.id = p.parent_id WHERE p.id = $1`, [paymentId]
  )).rows[0];
  if (!p) return;
  await notify({
    userId: p.user_id, type: 'charge_failed', dedupeKey: `chargefail:${paymentId}:${attempt}`,
    title: 'Card payment failed',
    body: `We couldn't charge ${money.format(p.amount, p.currency)} for a completed lesson.${final ? '' : ' We\'ll try again automatically.'} You can't book new classes until it's settled.`,
    link: '/parent/payment-methods', data: { paymentId, classId: p.class_id, actionLabel: 'Settle now' }
  });
});

const payoutPaid = safe(async function payoutPaid(payoutId) {
  const p = (await query(
    `SELECT po.amount, po.currency, t.user_id FROM payouts po JOIN teachers t ON t.id = po.teacher_id WHERE po.id = $1`, [payoutId]
  )).rows[0];
  if (!p) return;
  await notify({
    userId: p.user_id, type: 'payout_paid', dedupeKey: `payout:${payoutId}`,
    title: 'You\'ve been paid', body: `${money.format(p.amount, p.currency)} is on its way to your bank account.`,
    link: '/teacher/payouts', data: { payoutId, actionLabel: 'View payouts' }
  });
});

const teacherStatusChanged = safe(async function teacherStatusChanged(teacherId, status, reason) {
  const t = (await query('SELECT user_id, first_name FROM teachers WHERE id = $1', [teacherId])).rows[0];
  if (!t || !['approved', 'rejected', 'interviewed'].includes(status)) return;
  const messages = {
    approved: ['You\'re approved to teach', `Welcome aboard, ${t.first_name}! Set your hours and price so parents can book you.`, '/teacher/dashboard'],
    interviewed: ['Interview recorded', 'Thanks for meeting with us. We\'ll let you know the outcome soon.', '/teacher/dashboard'],
    rejected: ['Update on your application', `Thank you for applying, ${t.first_name}. We can't approve your application right now.${reason ? ` ${reason}` : ''}`, '/teacher/dashboard']
  };
  const [title, body, link] = messages[status];
  await notify({ userId: t.user_id, type: `teacher_${status}`, dedupeKey: `tstatus:${teacherId}:${status}:${Date.now()}`, title, body, link });
});

// ---------- Account (transactional) ----------

async function sendAccountEmail(userId, { type, title, body, link, actionLabel }) {
  await notify({ userId, type, title, body, link, transactional: true, data: { actionLabel } });
  // Don't wait for the next scheduler tick: password resets should arrive immediately
  dispatch().catch(err => console.error('Notification dispatch failed:', err.message));
}

// ---------- Reminders ----------

async function queueReminders() {
  const windows = [
    { key: 'r24', label: 'tomorrow', from: 60 * 23, to: 60 * 24 },
    { key: 'r1', label: 'in 1 hour', from: 0, to: 60 }
  ];
  let queued = 0;
  for (const w of windows) {
    const due = (await query(
      `SELECT id FROM classes WHERE status = 'confirmed'
       AND start_time > NOW() + ($1 || ' minutes')::interval AND start_time <= NOW() + ($2 || ' minutes')::interval`,
      [String(w.from), String(w.to)]
    )).rows;
    for (const { id } of due) {
      const c = await classParties(id);
      if (!c) continue;
      const online = c.delivery_mode === 'online';
      const join = online ? (w.key === 'r1' ? ' The classroom opens 15 minutes before.' : '') : '';
      await notify({
        userId: c.parent_user_id, type: 'class_reminder', reminder: true, dedupeKey: `${w.key}:${id}:p`,
        title: `Lesson ${w.label}`, body: `${c.studentName} has ${c.subject} with ${c.teacherName} on ${c.parentWhen}.${join}`,
        link: online ? `/classroom/${id}` : '/parent/classes', data: { classId: id, actionLabel: online ? 'Open classroom' : 'View class' }
      });
      await notify({
        userId: c.teacher_user_id, type: 'class_reminder', reminder: true, dedupeKey: `${w.key}:${id}:t`,
        title: `Lesson ${w.label}`, body: `${c.subject} with ${c.studentName} on ${c.teacherWhen}.${join}`,
        link: online ? `/classroom/${id}` : '/teacher/classes', data: { classId: id, actionLabel: online ? 'Open classroom' : 'View class' }
      });
      queued++;
    }
  }
  return queued;
}

let timer;
function startScheduler(intervalMs = 60 * 1000) {
  if (timer) return;
  const tick = async () => {
    const client = await pool.connect();
    try {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [NOTIFY_LOCK_ID]);
      if (!rows[0].locked) return;
      try {
        await queueReminders();
        await dispatch();
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [NOTIFY_LOCK_ID]);
      }
    } catch (error) {
      console.error('Notification scheduler error:', error.message);
    } finally {
      client.release();
    }
  };
  timer = setInterval(tick, intervalMs);
  timer.unref();
  setTimeout(tick, 3000).unref();
}

module.exports = {
  getPreferences, setPreferences, publicPreferences, notify, dispatch, renderEmail, escapeHtml,
  classBooked, seriesBooked, classCancelled, classCompleted, chargeFailed, payoutPaid, teacherStatusChanged,
  sendAccountEmail, queueReminders, startScheduler
};
