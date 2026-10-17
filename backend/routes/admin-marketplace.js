// Admin: marketplace operations — overview, classes, payments, payouts, settings, interviews.
// Mounted at /api/admin alongside routes/admin.js.
const express = require('express');
const Joi = require('joi');
const { query, transaction } = require('../db');
const { auth, authorize } = require('../middleware/auth');
const ledger = require('../services/ledger');
const notifications = require('../services/notifications');
const { sendStripePayout, tryInstantStripePayout } = require('../services/payouts');
const billing = require('../services/billing');
const classroom = require('../services/classroom');

const moneyCodes = () => require('../services/money').CODES;
const router = express.Router();
router.use(auth, authorize('admin'));

const page = (req, defaultLimit = 25) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || defaultLimit, 1), 200);
  const pageNum = Math.max(parseInt(req.query.page, 10) || 1, 1);
  return { limit, offset: (pageNum - 1) * limit, page: pageNum };
};

// ---------- Overview ----------
router.get('/overview', async (req, res) => {
  try {
    const [people, classes, money, ledgerTotals, trend, refunds] = await Promise.all([
      query(`SELECT
        (SELECT COUNT(*) FROM teachers)::int AS teachers,
        (SELECT COUNT(*) FROM teachers WHERE status = 'pending')::int AS pending_teachers,
        (SELECT COUNT(*) FROM teachers WHERE status = 'approved')::int AS approved_teachers,
        (SELECT COUNT(*) FROM parents)::int AS parents,
        (SELECT COUNT(*) FROM students)::int AS students`),
      query(`SELECT
        COUNT(*) FILTER (WHERE status = 'scheduled')::int AS awaiting_payment,
        COUNT(*) FILTER (WHERE status = 'confirmed' AND start_time > NOW())::int AS upcoming,
        COUNT(*) FILTER (WHERE status = 'confirmed' AND start_time <= NOW())::int AS awaiting_completion,
        COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
        FROM classes`),
      // Money is never summed across currencies: one row per currency
      query(`SELECT currency,
        COALESCE(SUM(amount), 0) AS gross_volume,
        COALESCE(SUM(platform_fee), 0) AS platform_revenue,
        COALESCE(SUM(amount) FILTER (WHERE payment_date >= DATE_TRUNC('month', NOW())), 0) AS gross_this_month,
        COALESCE(SUM(platform_fee) FILTER (WHERE payment_date >= DATE_TRUNC('month', NOW())), 0) AS revenue_this_month,
        COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_payments
        FROM payments WHERE status = 'completed' OR status = 'pending'
        GROUP BY currency ORDER BY SUM(amount) DESC`),
      query(`SELECT currency,
        COALESCE(SUM(net_amount) FILTER (WHERE status = 'held'), 0) AS held,
        COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NULL), 0) AS available,
        COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NOT NULL), 0) AS in_payout,
        COALESCE(SUM(net_amount) FILTER (WHERE status = 'paid_out'), 0) AS paid_out
        FROM teacher_earnings GROUP BY currency ORDER BY currency`),
      query(`SELECT TO_CHAR(DATE_TRUNC('month', payment_date), 'YYYY-MM') AS month, currency,
               SUM(amount) AS gross, SUM(platform_fee) AS revenue, COUNT(*)::int AS payments
        FROM payments
        WHERE status = 'completed' AND payment_date >= DATE_TRUNC('month', NOW()) - INTERVAL '5 months'
        GROUP BY 1, 2 ORDER BY 1, 2`),
      query(`SELECT COUNT(*)::int AS count FROM teacher_earnings e
        JOIN payments p ON p.id = e.payment_id
        WHERE e.status = 'reversed' AND p.status = 'completed'`)
    ]);

    // `money`, `ledger` and `monthlyTrend` describe the main currency (most volume); the
    // *ByCurrency arrays have every currency.
    const empty = { gross_volume: 0, platform_revenue: 0, gross_this_month: 0, revenue_this_month: 0, pending_payments: 0 };
    const mainCurrency = money.rows[0]?.currency || (await ledger.getSetting('default_currency', 'USD'));
    const mainLedger = ledgerTotals.rows.find(r => r.currency === mainCurrency) || { held: 0, available: 0, in_payout: 0, paid_out: 0 };
    res.json({
      people: people.rows[0],
      classes: classes.rows[0],
      currency: mainCurrency,
      money: { ...empty, ...(money.rows[0] || {}), currency: mainCurrency, commission_rate: await ledger.getCommissionRate() },
      ledger: { ...mainLedger, currency: mainCurrency },
      moneyByCurrency: money.rows,
      ledgerByCurrency: ledgerTotals.rows,
      monthlyTrend: trend.rows.filter(r => r.currency === mainCurrency),
      monthlyTrendByCurrency: trend.rows,
      refundsDue: refunds.rows[0].count
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Failed to load overview' });
  }
});

// ---------- Teachers ----------
router.get('/teachers', async (req, res) => {
  try {
    const { limit, offset } = page(req, 50);
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.status) {
      params.push(req.query.status);
      where += ` AND t.status = $${params.length}`;
    }
    if (req.query.search) {
      params.push(`%${req.query.search}%`);
      where += ` AND (t.first_name ILIKE $${params.length} OR t.last_name ILIKE $${params.length} OR t.email ILIKE $${params.length})`;
    }
    params.push(limit, offset);
    const result = await query(
      `SELECT t.id, t.first_name, t.last_name, t.email, t.phone_number, t.status, t.lesson_price, t.currency, t.timezone,
              t.subjects, t.created_at, t.stripe_payouts_enabled,
              (t.bank_account_number IS NOT NULL) AS has_bank_details,
              (SELECT COUNT(*) FROM classes c WHERE c.teacher_id = t.id AND c.status = 'completed')::int AS completed_classes,
              (SELECT COALESCE(SUM(net_amount), 0) FROM teacher_earnings e
                WHERE e.teacher_id = t.id AND e.status = 'available' AND e.payout_id IS NULL AND e.currency = t.currency) AS available_balance,
              (SELECT MIN(interview_date) FROM teacher_interviews i
                WHERE i.teacher_id = t.id AND i.status = 'scheduled') AS next_interview
       FROM teachers t ${where}
       ORDER BY t.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Admin teachers error:', error);
    res.status(500).json({ error: 'Failed to load teachers' });
  }
});

const teacherUpdateSchema = Joi.object({
  lessonPrice: Joi.number().positive().precision(2),
  currency: Joi.string().uppercase().valid(...moneyCodes()),
  status: Joi.string().valid('pending', 'interviewed', 'approved', 'rejected'),
  reason: Joi.string().max(500).allow('', null)
}).or('lessonPrice', 'currency', 'status');

router.patch('/teachers/:teacherId', async (req, res) => {
  try {
    const { error, value } = teacherUpdateSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const previous = (await query('SELECT status FROM teachers WHERE id = $1', [req.params.teacherId])).rows[0];
    const result = await query(
      `UPDATE teachers SET lesson_price = COALESCE($2, lesson_price), status = COALESCE($3, status),
              currency = COALESCE($4, currency)
       WHERE id = $1 RETURNING id, status, lesson_price, currency`,
      [req.params.teacherId, value.lessonPrice ?? null, value.status ?? null, value.currency ?? null]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Teacher not found' });
    await ledger.logActivity(null, {
      userId: req.user.id, action: 'teacher_updated', entityType: 'teacher',
      entityId: result.rows[0].id, details: value
    });
    if (value.status && previous && previous.status !== value.status) {
      notifications.teacherStatusChanged(result.rows[0].id, value.status, value.reason);
    }
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Admin teacher update error:', error);
    res.status(500).json({ error: 'Failed to update teacher' });
  }
});

// ---------- Interviews ----------
const interviewSchema = Joi.object({
  interviewDate: Joi.date().iso().required(),
  notes: Joi.string().allow('', null)
});

router.get('/teachers/:teacherId/interviews', async (req, res) => {
  try {
    const result = await query(
      `SELECT i.*, u.email AS interviewer_email FROM teacher_interviews i
       LEFT JOIN users u ON u.id = i.interviewer_id
       WHERE i.teacher_id = $1 ORDER BY i.interview_date DESC`,
      [req.params.teacherId]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Admin interviews error:', error);
    res.status(500).json({ error: 'Failed to load interviews' });
  }
});

router.post('/teachers/:teacherId/interviews', async (req, res) => {
  try {
    const { error, value } = interviewSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const result = await query(
      `INSERT INTO teacher_interviews (teacher_id, interviewer_id, interview_date, notes)
       SELECT id, $2, $3, $4 FROM teachers WHERE id = $1
       RETURNING *`,
      [req.params.teacherId, req.user.id, value.interviewDate, value.notes || null]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Teacher not found' });
    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Admin schedule interview error:', error);
    res.status(500).json({ error: 'Failed to schedule interview' });
  }
});

const interviewResultSchema = Joi.object({
  status: Joi.string().valid('completed', 'cancelled').required(),
  rating: Joi.number().integer().min(1).max(5).when('status', { is: 'completed', then: Joi.required() }),
  notes: Joi.string().allow('', null)
});

// Completing an interview moves a pending teacher to 'interviewed'.
router.patch('/interviews/:interviewId', async (req, res) => {
  try {
    const { error, value } = interviewResultSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const interview = await transaction(async (client) => {
      const updated = await client.query(
        `UPDATE teacher_interviews SET status = $2, rating = $3, notes = COALESCE($4, notes)
         WHERE id = $1 RETURNING *`,
        [req.params.interviewId, value.status, value.rating || null, value.notes ?? null]
      );
      if (updated.rows.length && value.status === 'completed') {
        await client.query(
          `UPDATE teachers SET status = 'interviewed' WHERE id = $1 AND status = 'pending'`,
          [updated.rows[0].teacher_id]
        );
      }
      return updated.rows[0];
    });
    if (!interview) return res.status(404).json({ error: 'Interview not found' });
    res.json(interview);
  } catch (error) {
    console.error('Admin interview update error:', error);
    res.status(500).json({ error: 'Failed to update interview' });
  }
});

// ---------- Classes ----------
router.get('/classes', async (req, res) => {
  try {
    const { limit, offset } = page(req);
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.status) {
      params.push(req.query.status);
      where += ` AND c.status = $${params.length}`;
    }
    if (req.query.teacherId) {
      params.push(req.query.teacherId);
      where += ` AND c.teacher_id = $${params.length}`;
    }
    params.push(limit, offset);
    const result = await query(
      `SELECT c.id, c.subject, c.start_time, c.end_time, c.status, c.price_per_lesson, c.currency, c.completed_at,
              c.cancellation_reason, c.billing_mode, c.delivery_mode,
              (SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(a.left_at, NOW()) - a.joined_at)) / 60), 0)::int
                 FROM class_attendance a WHERE a.class_id = c.id AND a.role = 'teacher') AS teacher_minutes,
              (SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(a.left_at, NOW()) - a.joined_at)) / 60), 0)::int
                 FROM class_attendance a WHERE a.class_id = c.id AND a.role = 'parent') AS student_minutes,
              t.id AS teacher_id, t.first_name || ' ' || t.last_name AS teacher_name,
              s.first_name || ' ' || s.last_name AS student_name,
              p.first_name || ' ' || p.last_name AS parent_name,
              pay.status AS payment_status, pay.payment_method,
              e.status AS earning_status
       FROM classes c
       JOIN teachers t ON t.id = c.teacher_id
       JOIN students s ON s.id = c.student_id
       JOIN parents p ON p.id = s.parent_id
       LEFT JOIN payments pay ON pay.class_id = c.id
       LEFT JOIN teacher_earnings e ON e.class_id = c.id
       ${where}
       ORDER BY c.start_time DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Admin classes error:', error);
    res.status(500).json({ error: 'Failed to load classes' });
  }
});

// Admin override: mark a class completed without classroom attendance evidence
// (in-person lessons, connection problems). Logged with the admin's reason.
router.post('/classes/:classId/complete', async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 500) : null;
    if (!reason) return res.status(400).json({ error: 'A reason is required' });
    const result = await transaction(async (client) => {
      const updated = await client.query(
        `UPDATE classes SET status = 'completed', completed_at = NOW()
         WHERE id = $1 AND status = 'confirmed' RETURNING *`,
        [req.params.classId]
      );
      if (!updated.rows.length) return null;
      const earning = await ledger.releaseEarningForClass(client, updated.rows[0].id, req.user.id);
      await ledger.logActivity(client, {
        userId: req.user.id, action: 'class_completed_by_admin', entityType: 'class',
        entityId: updated.rows[0].id, details: { reason }
      });
      return { ...updated.rows[0], earning };
    });
    if (!result) return res.status(409).json({ error: 'Only confirmed classes can be completed' });
    const charge = result.billing_mode === 'pay_after' ? await billing.chargeCompletedClass(result.id) : null;
    const payout = await tryInstantStripePayout(result.id).catch(() => null);
    res.json({ ...result, charge, payout });
  } catch (error) {
    console.error('Admin complete class error:', error);
    res.status(500).json({ error: 'Failed to complete class' });
  }
});

router.get('/classes/:classId/attendance', async (req, res) => {
  try {
    const rows = await query(
      `SELECT a.role, a.joined_at, a.left_at, u.email FROM class_attendance a
       LEFT JOIN users u ON u.id = a.user_id WHERE a.class_id = $1 ORDER BY a.joined_at`,
      [req.params.classId]
    );
    res.json({ summary: await classroom.attendanceSummary(req.params.classId), sessions: rows.rows });
  } catch (error) {
    console.error('Admin attendance error:', error);
    res.status(500).json({ error: 'Failed to load attendance' });
  }
});

// ---------- Payments ----------
router.get('/payments', async (req, res) => {
  try {
    const { limit, offset } = page(req);
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.status) {
      params.push(req.query.status);
      where += ` AND pay.status = $${params.length}`;
    }
    if (req.query.provider) {
      params.push(req.query.provider);
      where += ` AND pay.payment_method = $${params.length}`;
    }
    if (req.query.refundDue === 'true') {
      where += ` AND pay.status = 'completed' AND e.status = 'reversed'`;
    }
    params.push(limit, offset);
    const result = await query(
      `SELECT pay.id, pay.class_id, pay.amount, pay.platform_fee, pay.teacher_amount, pay.currency,
              pay.payment_method, pay.status, pay.payment_date, pay.provider_reference, pay.created_at,
              pay.last_charge_error, pay.charge_attempts, pay.next_charge_attempt_at, c.billing_mode,
              p.first_name || ' ' || p.last_name AS parent_name,
              t.first_name || ' ' || t.last_name AS teacher_name,
              c.subject, c.status AS class_status, e.status AS earning_status
       FROM payments pay
       JOIN classes c ON c.id = pay.class_id
       JOIN teachers t ON t.id = pay.teacher_id
       LEFT JOIN parents p ON p.id = pay.parent_id
       LEFT JOIN teacher_earnings e ON e.payment_id = pay.id
       ${where}
       ORDER BY pay.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Admin payments error:', error);
    res.status(500).json({ error: 'Failed to load payments' });
  }
});

// Records that a refund was issued in the provider's dashboard.
router.post('/payments/:paymentId/mark-refunded', async (req, res) => {
  try {
    const result = await transaction(async (client) => {
      const updated = await client.query(
        `UPDATE payments SET status = 'refunded', refunded_at = NOW()
         WHERE id = $1 AND status = 'completed' RETURNING *`,
        [req.params.paymentId]
      );
      if (!updated.rows.length) return null;
      await client.query(
        `UPDATE teacher_earnings SET status = 'reversed'
         WHERE payment_id = $1 AND status IN ('held', 'available') AND payout_id IS NULL`,
        [req.params.paymentId]
      );
      await ledger.logActivity(client, {
        userId: req.user.id, action: 'payment_refunded', entityType: 'payment',
        entityId: updated.rows[0].id, details: { reference: req.body?.reference || null }
      });
      return updated.rows[0];
    });
    if (!result) return res.status(409).json({ error: 'Only completed payments can be refunded' });
    res.json(result);
  } catch (error) {
    console.error('Admin refund error:', error);
    res.status(500).json({ error: 'Failed to record refund' });
  }
});

// ---------- Payouts ----------
// Bank transfer needs an account number everywhere, plus a branch code for South African banks
const hasBankDetails = (r) => Boolean(r.bank_account_number && ((r.bank_country || 'ZA') !== 'ZA' || r.bank_branch_code));

router.get('/payouts/balances', async (req, res) => {
  try {
    const rows = await ledger.getAvailableBalances();
    res.json(rows.map(r => ({
      ...r,
      bank_account_number: r.bank_account_number ? `••••${r.bank_account_number.slice(-4)}` : null,
      has_bank_details: hasBankDetails(r),
      suggested_method: r.stripe_payouts_enabled ? 'stripe' : 'eft'
    })));
  } catch (error) {
    console.error('Admin balances error:', error);
    res.status(500).json({ error: 'Failed to load balances' });
  }
});

const payoutRunSchema = Joi.object({
  teacherIds: Joi.array().items(Joi.number().integer()).min(1),
  minimumAmount: Joi.number().min(0).default(0)
});

// Creates one pending payout per teacher and currency with an available balance. Teachers on
// Stripe Connect are paid immediately; everyone else is queued for EFT.
router.post('/payouts/run', async (req, res) => {
  try {
    const { error, value } = payoutRunSchema.validate(req.body || {});
    if (error) return res.status(400).json({ error: error.details[0].message });

    let balances = await ledger.getAvailableBalances();
    if (value.teacherIds) balances = balances.filter(b => value.teacherIds.includes(b.teacher_id));
    balances = balances.filter(b => Number(b.available_amount) >= value.minimumAmount);

    const created = [];
    const skipped = [];
    for (const b of balances) {
      const method = b.stripe_payouts_enabled ? 'stripe' : 'eft';
      if (method === 'eft' && !hasBankDetails(b)) {
        skipped.push({ teacherId: b.teacher_id, reason: 'No bank details on file' });
        continue;
      }
      const payout = await transaction(client =>
        ledger.createPayoutForTeacher(client, b.teacher_id, { method, createdBy: req.user.id, currency: b.currency }));
      if (!payout) continue;
      if (method === 'stripe') {
        try {
          created.push(await sendStripePayout(payout.id, req.user.id));
        } catch (err) {
          skipped.push({ teacherId: b.teacher_id, reason: `Stripe transfer failed: ${err.message}` });
        }
      } else {
        created.push(payout);
      }
    }
    res.json({ created, skipped });
  } catch (error) {
    console.error('Admin payout run error:', error);
    res.status(500).json({ error: 'Failed to run payouts' });
  }
});

router.get('/payouts', async (req, res) => {
  try {
    const { limit, offset } = page(req);
    const params = [];
    let where = 'WHERE 1 = 1';
    if (req.query.status) {
      params.push(req.query.status);
      where += ` AND po.status = $${params.length}`;
    }
    params.push(limit, offset);
    const result = await query(
      `SELECT po.*, t.first_name || ' ' || t.last_name AS teacher_name, t.bank_name,
              (SELECT COUNT(*) FROM teacher_earnings e WHERE e.payout_id = po.id)::int AS earnings_count
       FROM payouts po JOIN teachers t ON t.id = po.teacher_id
       ${where}
       ORDER BY po.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Admin payouts error:', error);
    res.status(500).json({ error: 'Failed to load payouts' });
  }
});

const csvCell = (v) => {
  const s = v === null || v === undefined ? '' : String(v);
  // Neutralise spreadsheet formula injection and quote everything
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

// Bank-upload style CSV of pending EFT payouts.
router.get('/payouts/export', async (req, res) => {
  try {
    const result = await query(
      `SELECT po.id, po.amount, po.currency, t.first_name, t.last_name, t.email,
              t.bank_name, t.bank_account_holder, t.bank_account_number, t.bank_branch_code, t.bank_account_type,
              t.bank_country, t.bank_swift
       FROM payouts po JOIN teachers t ON t.id = po.teacher_id
       WHERE po.method = 'eft' AND po.status = 'pending'
       ORDER BY po.currency, po.id`
    );
    const header = ['payout_id', 'beneficiary', 'account_holder', 'bank', 'bank_country', 'account_number_or_iban',
      'branch_code', 'swift_bic', 'account_type', 'amount', 'currency', 'reference', 'email'];
    const lines = result.rows.map(r => [
      r.id, `${r.first_name} ${r.last_name}`, r.bank_account_holder, r.bank_name, r.bank_country, r.bank_account_number,
      r.bank_branch_code, r.bank_swift, r.bank_account_type, r.amount, r.currency, `TAALIMX PAYOUT ${r.id}`, r.email
    ].map(csvCell).join(','));
    await ledger.logActivity(null, {
      userId: req.user.id, action: 'payouts_exported', entityType: 'payout',
      details: { count: result.rows.length }
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="taalimx-payouts-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send([header.join(','), ...lines].join('\n'));
  } catch (error) {
    console.error('Admin payout export error:', error);
    res.status(500).json({ error: 'Failed to export payouts' });
  }
});

router.post('/payouts/:payoutId/mark-paid', async (req, res) => {
  try {
    const reference = typeof req.body?.reference === 'string' ? req.body.reference.slice(0, 255) : null;
    const payout = await transaction(client =>
      ledger.markPayoutPaid(client, req.params.payoutId, { reference, processedBy: req.user.id }));
    if (!payout) return res.status(409).json({ error: 'Payout is not pending' });
    notifications.payoutPaid(payout.id);
    res.json(payout);
  } catch (error) {
    console.error('Admin mark paid error:', error);
    res.status(500).json({ error: 'Failed to mark payout as paid' });
  }
});

router.post('/payouts/:payoutId/mark-failed', async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 500) : null;
    const status = req.body?.cancel ? 'cancelled' : 'failed';
    const payout = await transaction(client =>
      ledger.markPayoutFailed(client, req.params.payoutId, { reason, processedBy: req.user.id, status }));
    if (!payout) return res.status(409).json({ error: 'Payout is not pending' });
    res.json(payout);
  } catch (error) {
    console.error('Admin mark failed error:', error);
    res.status(500).json({ error: 'Failed to update payout' });
  }
});

// ---------- Settings ----------
const settingsSchema = Joi.object({
  commission_rate: Joi.number().min(0).max(0.5),
  default_lesson_price: Joi.number().positive(),
  // Currency for new teachers until they choose their own
  default_currency: Joi.string().uppercase().valid(...moneyCodes()),
  enabled_payment_providers: Joi.array().items(Joi.string().valid('payfast', 'stripe', 'paypal')).min(1).unique(),
  require_attendance_for_completion: Joi.boolean(),
  min_attendance_minutes: Joi.number().integer().min(1).max(180),
  hold_hours_before_class: Joi.number().integer().min(1).max(144),
  max_charge_attempts: Joi.number().integer().min(1).max(10),
  recurring_weeks_ahead: Joi.number().integer().min(1).max(12),
  default_availability_start: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/),
  default_availability_end: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$|^24:00$/)
}).min(1);

router.get('/settings', async (req, res) => {
  try {
    const result = await query('SELECT key, value, updated_at FROM platform_settings ORDER BY key');
    res.json(Object.fromEntries(result.rows.map(r => [r.key, r.value])));
  } catch (error) {
    console.error('Admin settings error:', error);
    res.status(500).json({ error: 'Failed to load settings' });
  }
});

// Commission changes apply to new payments only; existing payments keep their snapshot.
router.put('/settings', async (req, res) => {
  try {
    const { error, value } = settingsSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    await transaction(async (client) => {
      for (const [key, v] of Object.entries(value)) {
        await client.query(
          `INSERT INTO platform_settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
          [key, JSON.stringify(v), req.user.id]
        );
      }
      await ledger.logActivity(client, { userId: req.user.id, action: 'settings_updated', details: value });
    });
    const result = await query('SELECT key, value FROM platform_settings ORDER BY key');
    res.json(Object.fromEntries(result.rows.map(r => [r.key, r.value])));
  } catch (error) {
    console.error('Admin settings update error:', error);
    res.status(500).json({ error: 'Failed to update settings' });
  }
});

module.exports = router;
