const express = require('express');
const Joi = require('joi');
const { query, transaction } = require('../db');
const { auth, authorize } = require('../middleware/auth');
const ledger = require('../services/ledger');
const stripeProvider = require('../services/payments/stripe');
const availability = require('../services/availability');
const time = require('../services/time');
const money = require('../services/money');

const router = express.Router();

// Validation schemas
const teacherProfileSchema = Joi.object({
  firstName: Joi.string().required(),
  lastName: Joi.string().required(),
  idNumber: Joi.string().required(),
  phoneNumber: Joi.string().required(),
  address: Joi.string().allow(''),
  driversLicenseNumber: Joi.string().allow(''),
  driversLicenseExpiry: Joi.date().allow(null),
  policeClearanceNumber: Joi.string().required(),
  policeClearanceExpiry: Joi.date().required()
});

const qualificationSchema = Joi.object({
  institution: Joi.string().required(),
  qualification: Joi.string().required(),
  yearCompleted: Joi.number().integer().min(1900).max(new Date().getFullYear()).required()
});

// Get teacher profile
router.get('/profile', auth, authorize('teacher'), async (req, res) => {
  try {
    const profileResult = await query(
      'SELECT * FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (profileResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacher = profileResult.rows[0];

    // Get qualifications
    const qualificationsResult = await query(
      'SELECT * FROM teacher_qualifications WHERE teacher_id = $1 ORDER BY year_completed DESC',
      [teacher.id]
    );

    res.json({
      ...teacher,
      qualifications: qualificationsResult.rows
    });

  } catch (error) {
    console.error('Error fetching teacher profile:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Update teacher profile
router.put('/profile', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = teacherProfileSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const {
      firstName,
      lastName,
      idNumber,
      phoneNumber,
      address,
      driversLicenseNumber,
      driversLicenseExpiry,
      policeClearanceNumber,
      policeClearanceExpiry
    } = value;

    const result = await query(
      `UPDATE teachers 
       SET first_name = $1, last_name = $2, id_number = $3, phone_number = $4, 
           address = $5, drivers_license_number = $6, drivers_license_expiry = $7,
           police_clearance_number = $8, police_clearance_expiry = $9
       WHERE user_id = $10
       RETURNING *`,
      [
        firstName, lastName, idNumber, phoneNumber, address,
        driversLicenseNumber, driversLicenseExpiry,
        policeClearanceNumber, policeClearanceExpiry,
        req.user.id
      ]
    );

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error updating teacher profile:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Add qualification
router.post('/qualifications', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = qualificationSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;
    const { institution, qualification, yearCompleted } = value;

    const result = await query(
      `INSERT INTO teacher_qualifications (teacher_id, institution, qualification, year_completed)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [teacherId, institution, qualification, yearCompleted]
    );

    res.status(201).json(result.rows[0]);

  } catch (error) {
    console.error('Error adding qualification:', error);
    res.status(500).json({ error: 'Failed to add qualification' });
  }
});

// Get all teachers (admin only)
router.get('/', auth, authorize('admin'), async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    let whereClause = '';
    const queryParams = [];
    
    if (status) {
      queryParams.push(status);
      whereClause = 'WHERE t.status = $1';
    }

    const teachersQuery = `
      SELECT t.*, u.email as user_email,
             COUNT(*) OVER() as total_count
      FROM teachers t
      JOIN users u ON t.user_id = u.id
      ${whereClause}
      ORDER BY t.created_at DESC
      LIMIT $${queryParams.length + 1} OFFSET $${queryParams.length + 2}
    `;

    queryParams.push(limit, offset);

    const result = await query(teachersQuery, queryParams);

    const teachers = result.rows;
    const totalCount = teachers.length > 0 ? parseInt(teachers[0].total_count) : 0;

    res.json({
      teachers: teachers.map(({ total_count, ...teacher }) => teacher),
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(totalCount / limit),
        totalCount
      }
    });

  } catch (error) {
    console.error('Error fetching teachers:', error);
    res.status(500).json({ error: 'Failed to fetch teachers' });
  }
});

// Update teacher status (admin only)
router.patch('/:teacherId/status', auth, authorize('admin'), async (req, res) => {
  try {
    const { teacherId } = req.params;
    const { status } = req.body;

    if (!['pending', 'interviewed', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const result = await query(
      'UPDATE teachers SET status = $1 WHERE id = $2 RETURNING *',
      [status, teacherId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error updating teacher status:', error);
    res.status(500).json({ error: 'Failed to update teacher status' });
  }
});

// Get teacher's classes
router.get('/classes', auth, authorize('teacher'), async (req, res) => {
  try {
    const { startDate, endDate, status } = req.query;

    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;

    let queryText = `
      SELECT c.*, s.first_name as student_first_name, s.last_name as student_last_name,
             p.first_name as parent_first_name, p.last_name as parent_last_name,
             p.phone_number as parent_phone
      FROM classes c
      JOIN students s ON c.student_id = s.id
      JOIN parents p ON s.parent_id = p.id
      WHERE c.teacher_id = $1
    `;

    const queryParams = [teacherId];
    let paramIndex = 2;

    if (startDate) {
      queryText += ` AND c.start_time >= $${paramIndex}`;
      queryParams.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      queryText += ` AND c.end_time <= $${paramIndex}`;
      queryParams.push(endDate);
      paramIndex++;
    }

    if (status) {
      queryText += ` AND c.status = $${paramIndex}`;
      queryParams.push(status);
    }

    queryText += ' ORDER BY c.start_time DESC';

    const result = await query(queryText, queryParams);

    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching teacher classes:', error);
    res.status(500).json({ error: 'Failed to fetch classes' });
  }
});

// Get teacher's earnings
router.get('/earnings', auth, authorize('teacher'), async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;

    // Net of commission, from the earnings ledger. "paid" = paid out to the teacher,
    // "pending" = earned but not yet paid out (held or available).
    let queryText = `
      SELECT 
        DATE_TRUNC('month', COALESCE(c.completed_at, c.start_time)) as month,
        COUNT(*) as lesson_count,
        SUM(e.net_amount) as total_earned,
        SUM(CASE WHEN e.status = 'paid_out' THEN e.net_amount ELSE 0 END) as paid_amount,
        SUM(CASE WHEN e.status IN ('held', 'available') THEN e.net_amount ELSE 0 END) as pending_amount
      FROM teacher_earnings e
      JOIN classes c ON c.id = e.class_id
      WHERE e.teacher_id = $1 AND e.status <> 'reversed'
    `;

    const queryParams = [teacherId];
    let paramIndex = 2;

    if (startDate) {
      queryText += ` AND c.start_time >= $${paramIndex}`;
      queryParams.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      queryText += ` AND c.start_time <= $${paramIndex}`;
      queryParams.push(endDate);
    }

    queryText += ' GROUP BY 1 ORDER BY month DESC';

    const result = await query(queryText, queryParams);

    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching teacher earnings:', error);
    res.status(500).json({ error: 'Failed to fetch earnings' });
  }
});

async function currentTeacher(userId) {
  const result = await query('SELECT * FROM teachers WHERE user_id = $1', [userId]);
  return result.rows[0];
}

// Wallet: ledger totals, recent earnings and payouts for the logged-in teacher.
router.get('/wallet', auth, authorize('teacher'), async (req, res) => {
  try {
    const teacher = await currentTeacher(req.user.id);
    if (!teacher) return res.status(404).json({ error: 'Teacher profile not found' });

    const [totals, earnings, payouts] = await Promise.all([
      query(
        `SELECT
           COALESCE(SUM(net_amount) FILTER (WHERE status = 'held'), 0) AS held,
           COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NULL), 0) AS available,
           COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NOT NULL), 0) AS in_payout,
           COALESCE(SUM(net_amount) FILTER (WHERE status = 'paid_out'), 0) AS paid_out
         FROM teacher_earnings WHERE teacher_id = $1 AND currency = $2`,
        [teacher.id, teacher.currency]
      ),
      query(
        `SELECT e.id, e.class_id, e.currency, e.gross_amount, e.commission_amount, e.net_amount, e.status, e.available_at,
                e.payout_id, c.subject, c.start_time, s.first_name || ' ' || s.last_name AS student_name
         FROM teacher_earnings e
         JOIN classes c ON c.id = e.class_id
         JOIN students s ON s.id = c.student_id
         WHERE e.teacher_id = $1
         ORDER BY c.start_time DESC LIMIT 100`,
        [teacher.id]
      ),
      query(
        `SELECT id, amount, currency, method, status, reference, processed_at, created_at
         FROM payouts WHERE teacher_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [teacher.id]
      )
    ]);

    // Earnings in a currency the teacher no longer prices in (they switched) are listed separately
    const other = (await query(
      `SELECT currency,
              COALESCE(SUM(net_amount) FILTER (WHERE status = 'held'), 0) AS held,
              COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NULL), 0) AS available,
              COALESCE(SUM(net_amount) FILTER (WHERE status = 'available' AND payout_id IS NOT NULL), 0) AS in_payout,
              COALESCE(SUM(net_amount) FILTER (WHERE status = 'paid_out'), 0) AS paid_out
       FROM teacher_earnings WHERE teacher_id = $1 AND currency <> $2 GROUP BY currency ORDER BY currency`,
      [teacher.id, teacher.currency]
    )).rows;

    res.json({
      // totals are in `currency`, the teacher's current pricing currency
      currency: teacher.currency,
      totals: totals.rows[0],
      otherCurrencies: other,
      earnings: earnings.rows,
      payouts: payouts.rows,
      payoutMethod: teacher.stripe_payouts_enabled ? 'stripe' : 'eft',
      hasBankDetails: hasBankDetails(teacher)
    });
  } catch (error) {
    console.error('Error fetching teacher wallet:', error);
    res.status(500).json({ error: 'Failed to fetch wallet' });
  }
});

// Works for any country: the account number may be an IBAN. South African accounts
// also need a branch code and account type; elsewhere a SWIFT/BIC is usually needed.
const payoutDetailsSchema = Joi.object({
  bankCountry: Joi.string().uppercase().pattern(/^[A-Z]{2}$/).default('ZA')
    .messages({ 'string.pattern.base': 'Choose the country your bank is in' }),
  bankName: Joi.string().max(100).required(),
  accountHolder: Joi.string().max(200).required(),
  accountNumber: Joi.string().replace(/\s+/g, '').uppercase().pattern(/^[A-Z0-9]{6,34}$/).required()
    .messages({ 'string.pattern.base': 'Enter your account number or IBAN (6-34 letters and digits)' }),
  branchCode: Joi.string().max(20).allow('', null)
    .when('bankCountry', { is: 'ZA', then: Joi.string().pattern(/^\d{4,10}$/).required() })
    .messages({ 'string.pattern.base': 'Branch code must be 4-10 digits' }),
  swift: Joi.string().replace(/\s+/g, '').uppercase().pattern(/^[A-Z0-9]{8}([A-Z0-9]{3})?$/).allow('', null)
    .messages({ 'string.pattern.base': 'SWIFT/BIC codes are 8 or 11 characters' }),
  accountType: Joi.string().valid('cheque', 'savings', 'transmission', 'current', 'checking').allow('', null)
});

const hasBankDetails = (t) =>
  Boolean(t.bank_account_number && ((t.bank_country || 'ZA') !== 'ZA' || t.bank_branch_code));

const maskAccount = (n) => (n ? `••••${n.slice(-4)}` : null);

router.get('/payout-details', auth, authorize('teacher'), async (req, res) => {
  try {
    const t = await currentTeacher(req.user.id);
    if (!t) return res.status(404).json({ error: 'Teacher profile not found' });
    res.json({
      bankName: t.bank_name,
      accountHolder: t.bank_account_holder,
      accountNumberMasked: maskAccount(t.bank_account_number),
      bankCountry: t.bank_country,
      branchCode: t.bank_branch_code,
      swift: t.bank_swift,
      accountType: t.bank_account_type,
      stripeConnected: Boolean(t.stripe_account_id),
      stripePayoutsEnabled: t.stripe_payouts_enabled
    });
  } catch (error) {
    console.error('Error fetching payout details:', error);
    res.status(500).json({ error: 'Failed to fetch payout details' });
  }
});

router.put('/payout-details', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = payoutDetailsSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const result = await query(
      `UPDATE teachers SET bank_name = $1, bank_account_holder = $2, bank_account_number = $3,
              bank_branch_code = $4, bank_account_type = $5, bank_country = $7, bank_swift = $8
       WHERE user_id = $6 RETURNING id`,
      [value.bankName, value.accountHolder, value.accountNumber, value.branchCode || null, value.accountType || null,
        req.user.id, value.bankCountry, value.swift || null]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Teacher profile not found' });
    await ledger.logActivity(null, {
      userId: req.user.id, action: 'payout_details_updated', entityType: 'teacher', entityId: result.rows[0].id
    });
    res.json({ message: 'Payout details saved', accountNumberMasked: maskAccount(value.accountNumber) });
  } catch (error) {
    console.error('Error saving payout details:', error);
    res.status(500).json({ error: 'Failed to save payout details' });
  }
});

// Starts (or resumes) Stripe Connect onboarding and returns the hosted link.
router.post('/stripe/connect', auth, authorize('teacher'), async (req, res) => {
  try {
    if (!stripeProvider.isConfigured()) {
      return res.status(400).json({ error: 'Stripe payouts are not available yet' });
    }
    const teacher = await currentTeacher(req.user.id);
    if (!teacher) return res.status(404).json({ error: 'Teacher profile not found' });
    const { accountId, url } = await stripeProvider.createConnectOnboardingLink({ teacher });
    if (accountId !== teacher.stripe_account_id) {
      await query('UPDATE teachers SET stripe_account_id = $1 WHERE id = $2', [accountId, teacher.id]);
    }
    res.json({ url });
  } catch (error) {
    console.error('Stripe Connect onboarding error:', error);
    res.status(500).json({ error: 'Could not start Stripe onboarding' });
  }
});

const teachingProfileSchema = Joi.object({
  lessonPrice: Joi.number().positive().max(1000000).precision(2),
  // ISO 4217; only affects lessons booked after the change
  currency: Joi.string().uppercase().valid(...money.CODES),
  lessonDurationMinutes: Joi.number().integer().valid(30, 45, 60, 90),
  bio: Joi.string().max(2000).allow(''),
  subjects: Joi.array().items(Joi.string().max(100)).max(20)
}).min(1);

// Price, duration, bio and subjects shown to parents when booking.
router.put('/teaching-profile', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = teachingProfileSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const result = await query(
      `UPDATE teachers SET lesson_price = COALESCE($1, lesson_price),
              lesson_duration_minutes = COALESCE($2, lesson_duration_minutes),
              bio = COALESCE($3, bio), subjects = COALESCE($4, subjects), currency = COALESCE($6, currency)
       WHERE user_id = $5
       RETURNING id, lesson_price, lesson_duration_minutes, bio, subjects, currency`,
      [value.lessonPrice ?? null, value.lessonDurationMinutes ?? null, value.bio ?? null, value.subjects ?? null, req.user.id,
        value.currency ?? null]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Teacher profile not found' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Error updating teaching profile:', error);
    res.status(500).json({ error: 'Failed to update teaching profile' });
  }
});

// ---------- Availability (wall-clock times in the teacher's own IANA timezone, e.g. Africa/Cairo) ----------

const teacherIdFor = async (userId) => (await query('SELECT id FROM teachers WHERE user_id = $1', [userId])).rows[0]?.id;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;

const windowsResponse = async (teacherId) => {
  const teacher = await availability.loadTeacher(teacherId);
  const weekly = await availability.getWeekly(teacherId);
  const timeOff = (await query(
    `SELECT id, starts_at, ends_at, reason FROM teacher_time_off WHERE teacher_id = $1 AND ends_at > NOW() ORDER BY starts_at`,
    [teacherId]
  )).rows;
  return {
    timezone: teacher?.timezone || time.DEFAULT_TZ,
    usingDefault: weekly.usingDefault,
    windows: weekly.windows.map(w => ({ weekday: w.weekday, start: time.toHHMM(w.startMinute), end: time.toHHMM(w.endMinute) })),
    timeOff
  };
};

router.get('/availability', auth, authorize('teacher'), async (req, res) => {
  try {
    const teacherId = await teacherIdFor(req.user.id);
    if (!teacherId) return res.status(404).json({ error: 'Teacher profile not found' });
    res.json(await windowsResponse(teacherId));
  } catch (error) {
    console.error('Error fetching availability:', error);
    res.status(500).json({ error: 'Failed to fetch availability' });
  }
});

const weeklySchema = Joi.object({
  // Optional: the timezone these hours are in (also becomes the teacher's timezone)
  timezone: Joi.string().max(64),
  windows: Joi.array().max(50).items(Joi.object({
    weekday: Joi.number().integer().min(0).max(6).required(),
    start: Joi.string().pattern(HHMM).required(),
    end: Joi.string().pattern(HHMM).required()
  })).required()
});

// Replaces the weekly schedule. Already-booked classes are not affected.
router.put('/availability', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = weeklySchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const teacherId = await teacherIdFor(req.user.id);
    if (!teacherId) return res.status(404).json({ error: 'Teacher profile not found' });
    if (value.timezone !== undefined && !time.isValidTimezone(value.timezone)) {
      return res.status(400).json({ error: 'Unknown timezone' });
    }
    await transaction(async (client) => {
      if (value.timezone) await client.query('UPDATE teachers SET timezone = $2 WHERE id = $1', [teacherId, value.timezone]);
      await availability.setWeekly(client, teacherId, value.windows);
    });
    res.json(await windowsResponse(teacherId));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Error saving availability:', error);
    res.status(500).json({ error: 'Failed to save availability' });
  }
});

const timeOffSchema = Joi.object({
  startsAt: Joi.date().iso().required(),
  endsAt: Joi.date().iso().greater(Joi.ref('startsAt')).required(),
  reason: Joi.string().max(200).allow('', null)
});

router.post('/time-off', auth, authorize('teacher'), async (req, res) => {
  try {
    const { error, value } = timeOffSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const teacherId = await teacherIdFor(req.user.id);
    if (!teacherId) return res.status(404).json({ error: 'Teacher profile not found' });
    // Booked classes in the period must be cancelled first, so parents are told
    const clashes = (await query(
      `SELECT id, subject, start_time FROM classes WHERE teacher_id = $1 AND status IN ('scheduled', 'confirmed')
       AND start_time < $3 AND end_time > $2 ORDER BY start_time`,
      [teacherId, value.startsAt, value.endsAt]
    )).rows;
    if (clashes.length) {
      return res.status(409).json({
        error: `You have ${clashes.length} class(es) booked in that period. Cancel them first so the parents are notified.`,
        code: 'CLASSES_BOOKED', classes: clashes
      });
    }
    const row = (await query(
      `INSERT INTO teacher_time_off (teacher_id, starts_at, ends_at, reason) VALUES ($1, $2, $3, $4)
       RETURNING id, starts_at, ends_at, reason`,
      [teacherId, value.startsAt, value.endsAt, value.reason || null]
    )).rows[0];
    res.status(201).json(row);
  } catch (error) {
    console.error('Error adding time off:', error);
    res.status(500).json({ error: 'Failed to add time off' });
  }
});

router.delete('/time-off/:id', auth, authorize('teacher'), async (req, res) => {
  try {
    const teacherId = await teacherIdFor(req.user.id);
    const result = await query('DELETE FROM teacher_time_off WHERE id = $1 AND teacher_id = $2 RETURNING id', [req.params.id, teacherId]);
    if (!result.rows.length) return res.status(404).json({ error: 'Time off not found' });
    res.json({ removed: true });
  } catch (error) {
    console.error('Error removing time off:', error);
    res.status(500).json({ error: 'Failed to remove time off' });
  }
});

module.exports = router;

