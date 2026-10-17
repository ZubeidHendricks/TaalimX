const express = require('express');
const Joi = require('joi');
const { query } = require('../db');
const { auth, authorize } = require('../middleware/auth');

const router = express.Router();

// Validation schema
const parentProfileSchema = Joi.object({
  firstName: Joi.string().required(),
  lastName: Joi.string().required(),
  phoneNumber: Joi.string().required(),
  address: Joi.string().allow('')
});

// Get parent profile
router.get('/profile', auth, authorize('parent'), async (req, res) => {
  try {
    const result = await query(
      'SELECT * FROM parents WHERE user_id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Parent profile not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error fetching parent profile:', error);
    res.status(500).json({ error: 'Failed to fetch profile' });
  }
});

// Update parent profile
router.put('/profile', auth, authorize('parent'), async (req, res) => {
  try {
    const { error, value } = parentProfileSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { firstName, lastName, phoneNumber, address } = value;

    const result = await query(
      `UPDATE parents 
       SET first_name = $1, last_name = $2, phone_number = $3, address = $4
       WHERE user_id = $5
       RETURNING *`,
      [firstName, lastName, phoneNumber, address, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Parent profile not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error updating parent profile:', error);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Get parent's students with their classes
router.get('/students-with-classes', auth, authorize('parent'), async (req, res) => {
  try {
    // Get parent ID
    const parentResult = await query(
      'SELECT id FROM parents WHERE user_id = $1',
      [req.user.id]
    );

    if (parentResult.rows.length === 0) {
      return res.status(404).json({ error: 'Parent profile not found' });
    }

    const parentId = parentResult.rows[0].id;

    const result = await query(
      `SELECT 
        s.*,
        json_agg(
          json_build_object(
            'id', c.id,
            'subject', c.subject,
            'start_time', c.start_time,
            'end_time', c.end_time,
            'status', c.status,
            'price_per_lesson', c.price_per_lesson,
            'teacher_name', t.first_name || ' ' || t.last_name
          )
        ) FILTER (WHERE c.id IS NOT NULL) as classes
      FROM students s
      LEFT JOIN classes c ON s.id = c.student_id
      LEFT JOIN teachers t ON c.teacher_id = t.id
      WHERE s.parent_id = $1
      GROUP BY s.id
      ORDER BY s.created_at DESC`,
      [parentId]
    );

    res.json(result.rows);

  } catch (error) {
    console.error('Error fetching students with classes:', error);
    res.status(500).json({ error: 'Failed to fetch students with classes' });
  }
});

// Onboarding: profile -> at least one child -> done. The frontend shows the wizard
// until onboarding_completed_at is set.
router.get('/onboarding', auth, authorize('parent'), async (req, res) => {
  try {
    const result = await query(
      `SELECT p.id, p.first_name, p.last_name, p.phone_number, p.address, p.onboarding_completed_at,
              (SELECT COUNT(*) FROM students s WHERE s.parent_id = p.id)::int AS student_count,
              (SELECT COUNT(*) FROM payment_methods m WHERE m.parent_id = p.id AND m.status = 'active')::int AS card_count
       FROM parents p WHERE p.user_id = $1`,
      [req.user.id]
    );
    const p = result.rows[0];
    if (!p) return res.status(404).json({ error: 'Parent profile not found' });
    res.json({
      completed: Boolean(p.onboarding_completed_at),
      steps: {
        profile: Boolean(p.first_name && p.last_name && p.phone_number),
        children: p.student_count > 0,
        // optional: without a card the parent prepays each class instead
        paymentMethod: p.card_count > 0
      },
      studentCount: p.student_count
    });
  } catch (error) {
    console.error('Error fetching onboarding status:', error);
    res.status(500).json({ error: 'Failed to fetch onboarding status' });
  }
});

router.post('/onboarding/complete', auth, authorize('parent'), async (req, res) => {
  try {
    const result = await query(
      `UPDATE parents p SET onboarding_completed_at = COALESCE(onboarding_completed_at, NOW())
       WHERE p.user_id = $1 AND EXISTS (SELECT 1 FROM students s WHERE s.parent_id = p.id)
       RETURNING onboarding_completed_at`,
      [req.user.id]
    );
    if (!result.rows.length) {
      return res.status(400).json({ error: 'Add at least one child before finishing onboarding' });
    }
    res.json({ completed: true, completedAt: result.rows[0].onboarding_completed_at });
  } catch (error) {
    console.error('Error completing onboarding:', error);
    res.status(500).json({ error: 'Failed to complete onboarding' });
  }
});

module.exports = router;

