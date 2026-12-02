// Admin: site activity — a unified feed of what people do on TaalimX, daily trends, and a
// directory of every parent (with their children) and teacher. Mounted at /api/admin.
const express = require('express');
const { query } = require('../db');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();
router.use(auth, authorize('admin'));

const TZ = 'Africa/Johannesburg';

// Feed event kinds, grouped for the filter on the Activity tab
const GROUPS = {
  accounts: ['signup', 'child_added', 'payout_details_updated'],
  logins: ['login', 'login_failed'],
  classes: ['booked', 'booked_weekly', 'cancelled', 'completed', 'series_cancelled', 'series_occurrence_skipped'],
  money: ['paid', 'charge_failed', 'card_hold_failed', 'refund_due', 'refunded', 'payout_paid', 'payout_failed'],
  admin: ['class_completed_by_admin', 'teacher_updated', 'payout_created', 'payouts_exported', 'settings_updated'],
};

// Everything that happened, newest first. Built from the tables that already record each
// event (no double bookkeeping), plus activity_log for sign-ins.
const FEED_SQL = `
  WITH people AS (
    SELECT u.id AS user_id, u.role, u.email,
           COALESCE(NULLIF(TRIM(p.first_name || ' ' || p.last_name), ''),
                    NULLIF(TRIM(t.first_name || ' ' || t.last_name), ''), u.email) AS name
    FROM users u
    LEFT JOIN parents p ON p.user_id = u.id
    LEFT JOIN teachers t ON t.user_id = u.id
  ),
  events AS (
    SELECT u.created_at AS at, 'signup' AS kind, u.id AS user_id, jsonb_build_object('role', u.role) AS data
      FROM users u WHERE u.role <> 'admin'
    UNION ALL
    SELECT s.created_at, 'child_added', p.user_id,
           jsonb_build_object('child', s.first_name || ' ' || s.last_name, 'studentId', s.id)
      FROM students s JOIN parents p ON p.id = s.parent_id
    UNION ALL
    SELECT c.created_at, 'booked', p.user_id,
           jsonb_build_object('classId', c.id, 'subject', c.subject, 'start', c.start_time,
                              'teacher', t.first_name || ' ' || t.last_name, 'child', s.first_name,
                              'mode', c.delivery_mode)
      FROM classes c JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id
      JOIN teachers t ON t.id = c.teacher_id
      WHERE c.series_id IS NULL
    UNION ALL
    -- A weekly booking is one event, not one per generated week
    SELECT cs.created_at, 'booked_weekly', p.user_id,
           jsonb_build_object('seriesId', cs.id, 'subject', cs.subject, 'weekday', cs.weekday,
                              'startMinute', cs.start_minute, 'startsOn', cs.starts_on,
                              'teacher', t.first_name || ' ' || t.last_name, 'child', s.first_name,
                              'mode', cs.delivery_mode)
      FROM class_series cs JOIN students s ON s.id = cs.student_id JOIN parents p ON p.id = cs.parent_id
      JOIN teachers t ON t.id = cs.teacher_id
    UNION ALL
    SELECT c.cancelled_at, 'cancelled', p.user_id,
           jsonb_build_object('classId', c.id, 'subject', c.subject, 'start', c.start_time,
                              'teacher', t.first_name || ' ' || t.last_name, 'child', s.first_name,
                              'reason', c.cancellation_reason)
      FROM classes c JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id
      JOIN teachers t ON t.id = c.teacher_id
      WHERE c.cancelled_at IS NOT NULL
    UNION ALL
    SELECT c.completed_at, 'completed', t.user_id,
           jsonb_build_object('classId', c.id, 'subject', c.subject, 'child', s.first_name || ' ' || s.last_name)
      FROM classes c JOIN students s ON s.id = c.student_id JOIN teachers t ON t.id = c.teacher_id
      WHERE c.completed_at IS NOT NULL
    UNION ALL
    SELECT COALESCE(pay.payment_date, pay.updated_at), 'paid', par.user_id,
           jsonb_build_object('classId', pay.class_id, 'amount', pay.amount, 'currency', pay.currency,
                              'method', pay.payment_method)
      FROM payments pay JOIN parents par ON par.id = pay.parent_id
      WHERE pay.status IN ('completed', 'refunded')
    UNION ALL
    SELECT pay.refunded_at, 'refunded', par.user_id,
           jsonb_build_object('classId', pay.class_id, 'amount', pay.amount, 'currency', pay.currency)
      FROM payments pay JOIN parents par ON par.id = pay.parent_id
      WHERE pay.refunded_at IS NOT NULL
    UNION ALL
    SELECT po.processed_at, 'payout_' || po.status, t.user_id,
           jsonb_build_object('payoutId', po.id, 'amount', po.amount, 'currency', po.currency,
                              'method', po.method, 'reason', po.failure_reason)
      FROM payouts po JOIN teachers t ON t.id = po.teacher_id
      WHERE po.status IN ('paid', 'failed') AND po.processed_at IS NOT NULL
    UNION ALL
    -- Sign-ins and other logged actions. Skips entries the branches above already show.
    SELECT al.created_at, al.action, al.user_id,
           COALESCE(al.details, '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object('entityType', al.entity_type, 'entityId', al.entity_id))
      FROM activity_log al
      WHERE al.action NOT IN ('payment_completed', 'payment_refunded', 'payout_paid', 'earning_released')
  )
  SELECT e.at, e.kind, e.user_id, e.data, pe.name, pe.email, pe.role
  FROM events e
  LEFT JOIN people pe ON pe.user_id = e.user_id
  WHERE e.at IS NOT NULL`;

// GET /api/admin/activity?group=classes&userId=12&q=nadia&before=<ISO>&limit=50
router.get('/activity', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const params = [];
    let where = '';
    const kinds = GROUPS[req.query.group];
    if (kinds) {
      params.push(kinds);
      where += ` AND e.kind = ANY($${params.length})`;
    }
    if (req.query.userId) {
      params.push(parseInt(req.query.userId, 10) || 0);
      where += ` AND e.user_id = $${params.length}`;
    }
    if (req.query.q) {
      params.push(`%${String(req.query.q).trim().slice(0, 100)}%`);
      where += ` AND (pe.name ILIKE $${params.length} OR pe.email ILIKE $${params.length} OR e.data::text ILIKE $${params.length})`;
    }
    if (req.query.before && !Number.isNaN(Date.parse(req.query.before))) {
      params.push(new Date(req.query.before));
      where += ` AND e.at < $${params.length}`;
    }
    params.push(limit + 1);
    const { rows } = await query(`${FEED_SQL}${where} ORDER BY e.at DESC LIMIT $${params.length}`, params);
    const items = rows.slice(0, limit);
    res.json({
      items,
      nextBefore: rows.length > limit ? items[items.length - 1].at : null,
    });
  } catch (error) {
    console.error('Admin activity feed error:', error);
    res.status(500).json({ error: 'Failed to load activity' });
  }
});

// GET /api/admin/activity/stats — headline numbers and a 30-day daily trend
router.get('/activity/stats', async (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days, 10) || 30, 7), 90);
    const local = col => `(${col} AT TIME ZONE 'UTC' AT TIME ZONE '${TZ}')::date`;
    const [kpis, daily, apps] = await Promise.all([
      query(`SELECT
        (SELECT COUNT(*) FROM users WHERE role <> 'admin' AND last_seen_at >= NOW() - INTERVAL '24 hours')::int AS active_today,
        (SELECT COUNT(*) FROM users WHERE role <> 'admin' AND last_seen_at >= NOW() - INTERVAL '7 days')::int AS active_7d,
        (SELECT COUNT(*) FROM users WHERE role <> 'admin' AND last_seen_at >= NOW() - INTERVAL '30 days')::int AS active_30d,
        (SELECT COUNT(*) FROM users WHERE role <> 'admin')::int AS total_users,
        (SELECT COUNT(*) FROM users WHERE role = 'parent' AND created_at >= NOW() - INTERVAL '7 days')::int AS parent_signups_7d,
        (SELECT COUNT(*) FROM users WHERE role = 'teacher' AND created_at >= NOW() - INTERVAL '7 days')::int AS teacher_signups_7d,
        (SELECT COUNT(*) FROM users WHERE role <> 'admin' AND created_at >= NOW() - INTERVAL '14 days'
                                       AND created_at < NOW() - INTERVAL '7 days')::int AS signups_prev_7d,
        (SELECT COUNT(*) FROM classes WHERE series_id IS NULL AND created_at >= NOW() - INTERVAL '7 days')::int
          + (SELECT COUNT(*) FROM class_series WHERE created_at >= NOW() - INTERVAL '7 days')::int AS bookings_7d,
        (SELECT COUNT(*) FROM classes WHERE series_id IS NULL AND created_at >= NOW() - INTERVAL '14 days'
                                        AND created_at < NOW() - INTERVAL '7 days')::int
          + (SELECT COUNT(*) FROM class_series WHERE created_at >= NOW() - INTERVAL '14 days'
                                        AND created_at < NOW() - INTERVAL '7 days')::int AS bookings_prev_7d,
        (SELECT COUNT(*) FROM classes WHERE cancelled_at >= NOW() - INTERVAL '7 days')::int AS cancellations_7d,
        (SELECT COUNT(*) FROM classes WHERE completed_at >= NOW() - INTERVAL '7 days')::int AS completed_7d,
        (SELECT COUNT(*) FROM students WHERE created_at >= NOW() - INTERVAL '7 days')::int AS children_7d,
        (SELECT COUNT(*) FROM activity_log WHERE action = 'login_failed' AND created_at >= NOW() - INTERVAL '24 hours')::int AS failed_logins_24h,
        (SELECT COUNT(*) FROM payments WHERE status = 'failed')::int AS failed_payments_open`),
      query(`WITH d AS (
          SELECT generate_series(${local('NOW()')} - ($1::int - 1), ${local('NOW()')}, INTERVAL '1 day')::date AS day
        )
        SELECT TO_CHAR(d.day, 'YYYY-MM-DD') AS day,
          (SELECT COUNT(*) FROM users u WHERE u.role <> 'admin' AND ${local('u.created_at')} = d.day)::int AS signups,
          ((SELECT COUNT(*) FROM classes c WHERE c.series_id IS NULL AND ${local('c.created_at')} = d.day)
            + (SELECT COUNT(*) FROM class_series cs WHERE ${local('cs.created_at')} = d.day))::int AS bookings,
          (SELECT COUNT(*) FROM classes c WHERE ${local('c.completed_at')} = d.day)::int AS completed,
          (SELECT COUNT(*) FROM classes c WHERE ${local('c.cancelled_at')} = d.day)::int AS cancelled,
          (SELECT COUNT(DISTINCT al.user_id) FROM activity_log al
             WHERE al.action = 'login' AND ${local('al.created_at')} = d.day)::int AS signed_in
        FROM d ORDER BY d.day`, [days]),
      // Where people sign in from over the period: website vs the apps
      query(`SELECT COALESCE(details->>'app', 'Website') AS app, COUNT(*)::int AS logins,
               COUNT(DISTINCT user_id)::int AS people
             FROM activity_log WHERE action = 'login' AND created_at >= NOW() - ($1::int * INTERVAL '1 day')
             GROUP BY 1 ORDER BY 2 DESC`, [days]),
    ]);
    res.json({ days, kpis: kpis.rows[0], daily: daily.rows, apps: apps.rows });
  } catch (error) {
    console.error('Admin activity stats error:', error);
    res.status(500).json({ error: 'Failed to load activity stats' });
  }
});

// GET /api/admin/people?role=parent&q=nadia&sort=last_seen&page=1&limit=50
router.get('/people', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const pageNum = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const params = [];
    let where = `WHERE u.role <> 'admin'`;
    if (['parent', 'teacher'].includes(req.query.role)) {
      params.push(req.query.role);
      where += ` AND u.role = $${params.length}`;
    }
    if (req.query.q) {
      params.push(`%${String(req.query.q).trim().slice(0, 100)}%`);
      const i = params.length;
      where += ` AND (u.email ILIKE $${i} OR p.first_name || ' ' || p.last_name ILIKE $${i}
                 OR t.first_name || ' ' || t.last_name ILIKE $${i}
                 OR EXISTS (SELECT 1 FROM students s WHERE s.parent_id = p.id AND s.first_name || ' ' || s.last_name ILIKE $${i}))`;
    }
    const order = {
      newest: 'u.created_at DESC',
      last_seen: 'u.last_seen_at DESC NULLS LAST',
      name: 'name ASC',
    }[req.query.sort] || 'u.last_seen_at DESC NULLS LAST';

    const base = `FROM users u
      LEFT JOIN parents p ON p.user_id = u.id
      LEFT JOIN teachers t ON t.user_id = u.id
      ${where}`;
    params.push(limit, (pageNum - 1) * limit);
    const [rows, count] = await Promise.all([
      query(`SELECT u.id AS user_id, u.email, u.role, u.created_at, u.last_login_at, u.last_seen_at,
          u.email_verified_at IS NOT NULL AS email_verified,
          COALESCE(NULLIF(TRIM(p.first_name || ' ' || p.last_name), ''),
                   NULLIF(TRIM(t.first_name || ' ' || t.last_name), ''), u.email) AS name,
          COALESCE(p.phone_number, t.phone_number) AS phone,
          t.id AS teacher_id, t.status AS teacher_status, p.id AS parent_id,
          COALESCE((SELECT json_agg(json_build_object(
                      'id', s.id, 'name', s.first_name || ' ' || s.last_name, 'grade', s.grade,
                      'level', s.arabic_recitation_level, 'dateOfBirth', s.date_of_birth,
                      'upcoming', (SELECT COUNT(*) FROM classes c WHERE c.student_id = s.id
                                     AND c.status IN ('scheduled', 'confirmed') AND c.start_time > NOW()),
                      'completed', (SELECT COUNT(*) FROM classes c WHERE c.student_id = s.id AND c.status = 'completed'))
                    ORDER BY s.first_name)
                    FROM students s WHERE s.parent_id = p.id), '[]'::json) AS children,
          CASE WHEN t.id IS NOT NULL THEN
            (SELECT COUNT(*) FROM classes c WHERE c.teacher_id = t.id AND c.status = 'completed')
          ELSE
            (SELECT COUNT(*) FROM classes c JOIN students s ON s.id = c.student_id
              WHERE s.parent_id = p.id AND c.status = 'completed')
          END::int AS completed_classes,
          CASE WHEN t.id IS NOT NULL THEN
            (SELECT COUNT(*) FROM classes c WHERE c.teacher_id = t.id
               AND c.status IN ('scheduled', 'confirmed') AND c.start_time > NOW())
          ELSE
            (SELECT COUNT(*) FROM classes c JOIN students s ON s.id = c.student_id
              WHERE s.parent_id = p.id AND c.status IN ('scheduled', 'confirmed') AND c.start_time > NOW())
          END::int AS upcoming_classes
        ${base} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      query(`SELECT COUNT(*)::int AS total ${base}`, params.slice(0, -2)),
    ]);
    res.json({ people: rows.rows, total: count.rows[0].total, page: pageNum, limit });
  } catch (error) {
    console.error('Admin people error:', error);
    res.status(500).json({ error: 'Failed to load people' });
  }
});

module.exports = router;
