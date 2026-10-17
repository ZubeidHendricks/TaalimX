const express = require('express');
const Joi = require('joi');
const { query, transaction } = require('../db');
const { auth, authorize } = require('../middleware/auth');
const ledger = require('../services/ledger');
const { tryInstantStripePayout } = require('../services/payouts');
const billing = require('../services/billing');
const classroom = require('../services/classroom');
const booking = require('../services/booking');
const availability = require('../services/availability');
const notifications = require('../services/notifications');
const time = require('../services/time');

const router = express.Router();

// Validation schemas. The price is never taken from the client: it comes from the
// teacher's lesson_price (or the platform default).
const createClassSchema = Joi.object({
  teacherId: Joi.number().required(),
  studentId: Joi.number().required(),
  subject: Joi.string().required(),
  startTime: Joi.date().iso().greater('now').required(),
  endTime: Joi.date().iso().greater(Joi.ref('startTime')).required(),
  // 'card' = charge the saved card after the class (default when one exists); 'prepay' = pay now
  payment: Joi.string().valid('card', 'prepay'),
  deliveryMode: Joi.string().valid('online', 'in_person').default('online'),
  pricePerLesson: Joi.any().strip()
});

// Status changes go through /cancel and /complete so the ledger stays consistent.
const updateClassSchema = Joi.object({
  startTime: Joi.date().iso(),
  endTime: Joi.date().iso()
});

// Create a new class
router.post('/', auth, authorize('parent'), async (req, res) => {
  try {
    const { error, value } = createClassSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { teacherId, studentId, subject, startTime, endTime, deliveryMode } = value;
    const ctx = await booking.loadContext({ userId: req.user.id, teacherId, studentId });

    // Teacher waits for failed charges, so unpaid classes block new bookings
    await booking.assertNoDebt(ctx.parentId);

    // With a saved card the class is confirmed now and charged after it happens;
    // otherwise it stays 'scheduled' until the parent prepays through /api/checkout.
    // The card must be able to pay in the teacher's currency (PayFast cards are rand-only)
    const card = value.payment === 'prepay' ? null : await billing.getDefaultMethod(ctx.parentId, ctx.currency);
    if (value.payment === 'card' && !card) {
      return res.status(400).json({ error: `Add a card that can pay in ${ctx.currency}, or choose to pay now`, code: 'NO_SAVED_CARD' });
    }

    // Availability (teacher's timezone) and clashes are checked under a per-teacher lock
    const created = await booking.bookClass(ctx, {
      subject, start: new Date(startTime), end: new Date(endTime), deliveryMode, card
    });
    await booking.placeHoldIfDue(created);
    notifications.classBooked(created.classRow.id);

    res.status(201).json({
      ...created.classRow,
      paymentRequired: !card,
      savedCard: card ? { brand: card.brand, last4: card.last4 } : null
    });

  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message, code: error.code, ...error.extra });
    console.error('Error creating class:', error);
    res.status(500).json({ error: 'Failed to create class' });
  }
});

// ---------- Weekly recurring lessons (saved card only) ----------

const seriesSchema = Joi.object({
  teacherId: Joi.number().required(),
  studentId: Joi.number().required(),
  subject: Joi.string().max(100).required(),
  startTime: Joi.date().iso().greater('now').required(),
  weeks: Joi.number().integer().min(2).max(52).allow(null),
  deliveryMode: Joi.string().valid('online', 'in_person').default('online')
});

const parentIdFor = async (userId) => (await query('SELECT id FROM parents WHERE user_id = $1', [userId])).rows[0]?.id;

router.post('/recurring', auth, authorize('parent'), async (req, res) => {
  try {
    const { error, value } = seriesSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const result = await booking.createSeries({
      userId: req.user.id, teacherId: value.teacherId, studentId: value.studentId, subject: value.subject,
      firstStart: value.startTime, deliveryMode: value.deliveryMode, weeks: value.weeks || null
    });
    res.status(201).json(result);
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('Error creating weekly lessons:', error);
    res.status(500).json({ error: 'Failed to book weekly lessons' });
  }
});

router.get('/recurring', auth, async (req, res) => {
  try {
    let where;
    let param;
    if (req.user.role === 'parent') {
      where = 'cs.parent_id = $1';
      param = await parentIdFor(req.user.id);
    } else if (req.user.role === 'teacher') {
      where = 'cs.teacher_id = $1';
      param = (await query('SELECT id FROM teachers WHERE user_id = $1', [req.user.id])).rows[0]?.id;
    } else {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    const result = await query(
      `SELECT cs.id, cs.subject, cs.delivery_mode, cs.weekday, cs.start_minute, cs.duration_minutes, cs.timezone, cs.currency,
              cs.starts_on::text AS starts_on, cs.ends_on::text AS ends_on, cs.status, cs.created_at,
              cs.teacher_id, t.first_name || ' ' || t.last_name AS teacher_name,
              cs.student_id, s.first_name || ' ' || s.last_name AS student_name,
              (SELECT MIN(start_time) FROM classes c WHERE c.series_id = cs.id AND c.status = 'confirmed' AND c.start_time > NOW()) AS next_class_at,
              (SELECT COUNT(*)::int FROM classes c WHERE c.series_id = cs.id AND c.status = 'confirmed' AND c.start_time > NOW()) AS upcoming_count
       FROM class_series cs
       JOIN teachers t ON t.id = cs.teacher_id
       JOIN students s ON s.id = cs.student_id
       WHERE ${where}
       ORDER BY cs.status = 'cancelled', cs.created_at DESC`,
      [param]
    );
    // weekday/start_time_local are in the TEACHER's timezone (cs.timezone). Viewers elsewhere should
    // render next_class_at (or anchor_start when nothing is upcoming) in their own timezone instead.
    res.json(result.rows.map(r => ({
      ...r,
      start_time_local: `${String(Math.floor(r.start_minute / 60)).padStart(2, '0')}:${String(r.start_minute % 60).padStart(2, '0')}`,
      anchor_start: time.zonedToUtc(r.starts_on, r.start_minute, r.timezone || time.DEFAULT_TZ).toISOString()
    })));
  } catch (error) {
    console.error('Error listing weekly lessons:', error);
    res.status(500).json({ error: 'Failed to load weekly lessons' });
  }
});

router.post('/recurring/:seriesId/cancel', auth, authorize('parent'), async (req, res) => {
  try {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 500) : null;
    const result = await booking.cancelSeries(req.params.seriesId, {
      parentId: await parentIdFor(req.user.id), reason, byUserId: req.user.id
    });
    if (!result) return res.status(404).json({ error: 'Weekly lessons not found' });
    res.json(result);
  } catch (error) {
    console.error('Error cancelling weekly lessons:', error);
    res.status(500).json({ error: 'Failed to stop weekly lessons' });
  }
});

// Pausing stops new lessons being added; lessons already booked stay booked.
router.post('/recurring/:seriesId/:action(pause|resume)', auth, authorize('parent'), async (req, res) => {
  try {
    const row = await booking.setSeriesStatus(
      req.params.seriesId, await parentIdFor(req.user.id), req.params.action === 'pause' ? 'paused' : 'active'
    );
    if (!row) return res.status(404).json({ error: 'Weekly lessons not found' });
    res.json({ id: row.id, status: req.params.action === 'pause' ? 'paused' : 'active' });
  } catch (error) {
    console.error('Error updating weekly lessons:', error);
    res.status(500).json({ error: 'Failed to update weekly lessons' });
  }
});

// Get classes (for parents or teachers)
router.get('/', auth, async (req, res) => {
  try {
    const { status, startDate, endDate } = req.query;
    let queryText;
    let queryParams = [];

    if (req.user.role === 'parent') {
      // Get parent's ID
      const parentResult = await query(
        'SELECT id FROM parents WHERE user_id = $1',
        [req.user.id]
      );

      if (parentResult.rows.length === 0) {
        return res.status(404).json({ error: 'Parent profile not found' });
      }

      const parentId = parentResult.rows[0].id;

      queryText = `
        SELECT c.*, 
               s.first_name as student_first_name, s.last_name as student_last_name,
               t.first_name as teacher_first_name, t.last_name as teacher_last_name
        FROM classes c
        JOIN students s ON c.student_id = s.id
        JOIN teachers t ON c.teacher_id = t.id
        WHERE s.parent_id = $1
      `;
      queryParams.push(parentId);

    } else if (req.user.role === 'teacher') {
      // Get teacher's ID
      const teacherResult = await query(
        'SELECT id FROM teachers WHERE user_id = $1',
        [req.user.id]
      );

      if (teacherResult.rows.length === 0) {
        return res.status(404).json({ error: 'Teacher profile not found' });
      }

      const teacherId = teacherResult.rows[0].id;

      queryText = `
        SELECT c.*, 
               s.first_name as student_first_name, s.last_name as student_last_name,
               p.first_name as parent_first_name, p.last_name as parent_last_name
        FROM classes c
        JOIN students s ON c.student_id = s.id
        JOIN parents p ON s.parent_id = p.id
        WHERE c.teacher_id = $1
      `;
      queryParams.push(teacherId);
    }

    let paramIndex = 2;

    if (status) {
      queryText += ` AND c.status = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }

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

    queryText += ' ORDER BY c.start_time DESC';

    const result = await query(queryText, queryParams);
    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching classes:', error);
    res.status(500).json({ error: 'Failed to fetch classes' });
  }
});

// Get specific class
router.get('/:classId', auth, async (req, res) => {
  try {
    const { classId } = req.params;

    const result = await query(
      `SELECT c.*, 
              s.first_name as student_first_name, s.last_name as student_last_name,
              t.first_name as teacher_first_name, t.last_name as teacher_last_name,
              p.first_name as parent_first_name, p.last_name as parent_last_name
       FROM classes c
       JOIN students s ON c.student_id = s.id
       JOIN teachers t ON c.teacher_id = t.id
       JOIN parents p ON s.parent_id = p.id
       WHERE c.id = $1`,
      [classId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Class not found' });
    }

    // Check access permissions
    if (req.user.role === 'parent') {
      const parentResult = await query(
        'SELECT id FROM parents WHERE user_id = $1',
        [req.user.id]
      );
      
      if (parentResult.rows[0].id !== result.rows[0].parent_id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    } else if (req.user.role === 'teacher') {
      const teacherResult = await query(
        'SELECT id FROM teachers WHERE user_id = $1',
        [req.user.id]
      );
      
      if (teacherResult.rows[0].id !== result.rows[0].teacher_id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error fetching class:', error);
    res.status(500).json({ error: 'Failed to fetch class' });
  }
});

// Update class
router.put('/:classId', auth, async (req, res) => {
  try {
    const { classId } = req.params;
    const { error, value } = updateClassSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    // Check if user has permission to update the class
    let hasPermission = false;
    
    if (req.user.role === 'teacher') {
      const teacherResult = await query(
        'SELECT t.id FROM teachers t JOIN classes c ON t.id = c.teacher_id WHERE t.user_id = $1 AND c.id = $2',
        [req.user.id, classId]
      );
      hasPermission = teacherResult.rows.length > 0;
    } else if (req.user.role === 'parent') {
      const parentResult = await query(
        'SELECT p.id FROM parents p JOIN students s ON p.id = s.parent_id JOIN classes c ON s.id = c.student_id WHERE p.user_id = $1 AND c.id = $2',
        [req.user.id, classId]
      );
      hasPermission = parentResult.rows.length > 0;
    }

    if (!hasPermission) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    // Build update query
    const updates = [];
    const params = [];
    let paramIndex = 1;

    if (value.startTime) {
      updates.push(`start_time = $${paramIndex}`);
      params.push(value.startTime);
      paramIndex++;
    }

    if (value.endTime) {
      updates.push(`end_time = $${paramIndex}`);
      params.push(value.endTime);
      paramIndex++;
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No valid updates provided' });
    }

    // Rescheduling must respect the teacher's hours and other bookings
    const current = (await query('SELECT teacher_id, start_time, end_time FROM classes WHERE id = $1', [classId])).rows[0];
    if (current) {
      const newStart = new Date(value.startTime || current.start_time);
      const newEnd = new Date(value.endTime || current.end_time);
      if (newEnd <= newStart) return res.status(400).json({ error: 'End time must be after start time' });
      try {
        await availability.assertBookable({ query }, current.teacher_id, newStart, newEnd, { excludeClassId: Number(classId) });
      } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
        throw err;
      }
    }

    params.push(classId);
    const updateQuery = `UPDATE classes SET ${updates.join(', ')}
      WHERE id = $${paramIndex} AND status IN ('scheduled', 'confirmed') RETURNING *`;

    const result = await query(updateQuery, params);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Class not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error updating class:', error);
    res.status(500).json({ error: 'Failed to update class' });
  }
});

// Returns the class if the current teacher/parent is a party to it.
async function findOwnedClass(user, classId) {
  if (user.role === 'teacher') {
    const result = await query(
      'SELECT c.* FROM classes c JOIN teachers t ON t.id = c.teacher_id WHERE t.user_id = $1 AND c.id = $2',
      [user.id, classId]
    );
    return result.rows[0];
  }
  if (user.role === 'parent') {
    const result = await query(
      `SELECT c.* FROM classes c JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id
       WHERE p.user_id = $1 AND c.id = $2`,
      [user.id, classId]
    );
    return result.rows[0];
  }
  return undefined;
}

// Cancel class. A paid ('confirmed') class has its held earning reversed and is
// flagged as refund_due in the activity log for an admin to refund.
router.post('/:classId/cancel', auth, async (req, res) => {
  try {
    const { classId } = req.params;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 500) : null;

    const owned = await findOwnedClass(req.user, classId);
    if (!owned) {
      return res.status(403).json({ error: 'Permission denied' });
    }

    const result = await transaction(async (client) => {
      const classResult = await client.query(
        `UPDATE classes SET status = 'cancelled', cancelled_at = NOW(), cancellation_reason = $2
         WHERE id = $1 AND status IN ('scheduled', 'confirmed')
         RETURNING *`,
        [classId, reason]
      );
      if (classResult.rows.length === 0) return null;

      // Only prepaid classes have money in hand; pay-after classes just drop their card hold
      const wasPaid = owned.status === 'confirmed' && owned.billing_mode === 'prepaid';
      if (owned.billing_mode === 'pay_after') {
        // released after commit (calls Stripe)
      } else if (wasPaid) {
        await ledger.reverseEarningForClass(client, classId, req.user.id, reason || `cancelled by ${req.user.role}`);
      } else {
        await client.query(
          `UPDATE payments SET status = 'cancelled' WHERE class_id = $1 AND status = 'pending'`,
          [classId]
        );
      }
      return { ...classResult.rows[0], refundDue: wasPaid };
    });

    if (!result) {
      return res.status(409).json({ error: 'Class is already completed or cancelled' });
    }

    if (owned.billing_mode === 'pay_after') {
      await billing.releaseForCancelledClass(classId);
    }
    notifications.classCancelled(classId, { by: req.user.role });

    res.json(result);

  } catch (error) {
    console.error('Error cancelling class:', error);
    res.status(500).json({ error: 'Failed to cancel class' });
  }
});

// Complete class (teacher only). Only paid classes that have started can be
// completed; completion releases the teacher's earning for payout.
router.post('/:classId/complete', auth, authorize('teacher'), async (req, res) => {
  try {
    const { classId } = req.params;

    const owned = await findOwnedClass(req.user, classId);
    if (!owned) {
      return res.status(403).json({ error: 'Permission denied' });
    }
    if (owned.status === 'scheduled') {
      return res.status(409).json({ error: 'This class has not been paid for yet' });
    }
    if (owned.status !== 'confirmed') {
      return res.status(409).json({ error: `Class is already ${owned.status}` });
    }
    if (new Date(owned.start_time) > new Date()) {
      return res.status(409).json({ error: 'A class can only be completed after it has started' });
    }

    // Online classes need proof the lesson happened: both sides in the LiveKit room
    const attendance = await classroom.checkAttendanceForCompletion(owned);
    if (!attendance.ok) {
      return res.status(409).json({
        error: `Both you and the student need at least ${attendance.minimumMinutes} minutes in the online classroom ` +
          `before the class can be completed (you: ${attendance.teacherMinutes} min, student: ${attendance.studentMinutes} min). ` +
          'Ask an admin if the class happened outside the classroom.',
        code: 'ATTENDANCE_REQUIRED',
        attendance
      });
    }

    const result = await transaction(async (client) => {
      const classResult = await client.query(
        `UPDATE classes SET status = 'completed', completed_at = NOW()
         WHERE id = $1 AND status = 'confirmed'
         RETURNING *`,
        [classId]
      );
      if (classResult.rows.length === 0) return null;
      const earning = await ledger.releaseEarningForClass(client, classId, req.user.id);
      return { ...classResult.rows[0], earning };
    });

    if (!result) {
      return res.status(409).json({ error: 'Class is no longer awaiting completion' });
    }

    // Pay-after classes: charge the parent's saved card now (Uber-style)
    const charge = owned.billing_mode === 'pay_after'
      ? await billing.chargeCompletedClass(classId).catch(err => ({ status: 'failed', error: err.message }))
      : null;
    const earning = charge?.status === 'completed'
      ? (await query('SELECT * FROM teacher_earnings WHERE class_id = $1', [classId])).rows[0]
      : result.earning;

    // Best effort: card-paid classes for Stripe-connected teachers pay out right away.
    const payout = await tryInstantStripePayout(classId).catch(() => null);
    notifications.classCompleted(classId, { charge });

    res.json({ ...result, earning, charge, payout });

  } catch (error) {
    console.error('Error completing class:', error);
    res.status(500).json({ error: 'Failed to complete class' });
  }
});

// Join the LiveKit classroom (teacher, the student's parent, or a silent admin observer)
router.post('/:classId/join', auth, async (req, res) => {
  try {
    res.json(await classroom.createJoinToken(req.params.classId, req.user));
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message, ...error.extra });
    console.error('Error creating classroom token:', error);
    res.status(500).json({ error: 'Failed to join classroom' });
  }
});

// Attendance evidence for a class (parties and admins)
router.get('/:classId/attendance', auth, async (req, res) => {
  try {
    const c = await classroom.loadClassForUser(req.params.classId, req.user);
    if (!c) return res.status(404).json({ error: 'Class not found' });
    const { opensAt, closesAt } = classroom.joinWindow(c);
    res.json({ ...(await classroom.attendanceSummary(c.id)), opensAt, closesAt, deliveryMode: c.delivery_mode });
  } catch (error) {
    console.error('Error fetching attendance:', error);
    res.status(500).json({ error: 'Failed to fetch attendance' });
  }
});

module.exports = router;
