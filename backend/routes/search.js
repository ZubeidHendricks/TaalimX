const express = require('express');
const { query } = require('../db');
const { auth, authorize } = require('../middleware/auth');

const availability = require('../services/availability');
const time = require('../services/time');

const router = express.Router();

// Search teachers
router.get('/teachers', auth, authorize('parent'), async (req, res) => {
  try {
    const { 
      search, 
      subject, 
      minRate, 
      maxRate, 
      currency,
      location, 
      sortBy = 'rating',
      page = 1,
      limit = 12
    } = req.query;

    const offset = (page - 1) * limit;

    let queryText = `
      WITH teacher_stats AS (
        SELECT 
          t.id,
          t.first_name,
          t.last_name,
          t.address as location,
          t.lesson_duration_minutes,
          t.currency,
          t.timezone,
          COALESCE(NULLIF(t.subjects, '{}'), ARRAY_AGG(DISTINCT c.subject) FILTER (WHERE c.subject IS NOT NULL)) as subjects,
          t.bio,
          COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'completed') as total_classes,
          AVG(CASE WHEN ti.rating IS NOT NULL THEN ti.rating ELSE 4.0 END) as rating,
          EXTRACT(YEAR FROM AGE(NOW(), MIN(t.created_at))) as experience_years,
          COALESCE(t.lesson_price, AVG(c.price_per_lesson)) as hourly_rate
        FROM teachers t
        LEFT JOIN classes c ON t.id = c.teacher_id
        LEFT JOIN teacher_interviews ti ON t.id = ti.teacher_id AND ti.status = 'completed'
        WHERE t.status = 'approved'
        GROUP BY t.id
      ),
      teacher_qualifications AS (
        SELECT 
          teacher_id,
          json_agg(
            json_build_object(
              'institution', institution,
              'qualification', qualification,
              'year_completed', year_completed
            )
          ) as qualifications
        FROM teacher_qualifications
        GROUP BY teacher_id
      )
      SELECT 
        ts.id, ts.first_name, ts.last_name, ts.subjects, ts.bio, ts.total_classes, ts.rating,
        ts.experience_years, ts.hourly_rate, ts.lesson_duration_minutes, ts.currency, ts.timezone,
        COALESCE(tq.qualifications, '[]'::json) as qualifications
      FROM teacher_stats ts
      LEFT JOIN teacher_qualifications tq ON ts.id = tq.teacher_id
      WHERE 1=1
    `;

    const queryParams = [];
    let paramIndex = 1;

    // Apply filters
    if (search) {
      queryText += ` AND (ts.first_name ILIKE $${paramIndex} OR ts.last_name ILIKE $${paramIndex})`;
      queryParams.push(`%${search}%`);
      paramIndex++;
    }

    if (subject) {
      queryText += ` AND $${paramIndex} = ANY(ts.subjects)`;
      queryParams.push(subject);
      paramIndex++;
    }

    // Price filters only make sense within one currency
    if (currency) {
      queryText += ` AND ts.currency = $${paramIndex}`;
      queryParams.push(String(currency).toUpperCase());
      paramIndex++;
    }

    if (minRate) {
      queryText += ` AND ts.hourly_rate >= $${paramIndex}`;
      queryParams.push(parseFloat(minRate));
      paramIndex++;
    }

    if (maxRate) {
      queryText += ` AND ts.hourly_rate <= $${paramIndex}`;
      queryParams.push(parseFloat(maxRate));
      paramIndex++;
    }

    if (location) {
      queryText += ` AND ts.location ILIKE $${paramIndex}`;
      queryParams.push(`%${location}%`);
      paramIndex++;
    }

    // Apply sorting
    switch (sortBy) {
      case 'rating':
        queryText += ' ORDER BY ts.rating DESC NULLS LAST';
        break;
      case 'price_low':
        queryText += ' ORDER BY ts.hourly_rate ASC NULLS LAST';
        break;
      case 'price_high':
        queryText += ' ORDER BY ts.hourly_rate DESC NULLS LAST';
        break;
      case 'experience':
        queryText += ' ORDER BY ts.experience_years DESC NULLS LAST';
        break;
      default:
        queryText += ' ORDER BY ts.rating DESC NULLS LAST';
    }

    // Get total count for pagination
    const countQuery = `SELECT COUNT(*) FROM (${queryText}) as count_query`;
    const countResult = await query(countQuery, queryParams);
    const totalCount = parseInt(countResult.rows[0].count);

    // Add pagination
    queryText += ` LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(limit, offset);

    const result = await query(queryText, queryParams);

    res.json({
      teachers: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(totalCount / limit),
        totalCount
      }
    });

  } catch (error) {
    console.error('Error searching teachers:', error);
    res.status(500).json({ error: 'Failed to search teachers' });
  }
});

// Currencies teachers can price lessons in (and which providers can charge each)
router.get('/currencies', (req, res) => res.json(require('../services/money').list()));

// Get teacher profile details
router.get('/teachers/:teacherId', auth, async (req, res) => {
  try {
    const { teacherId } = req.params;

    // Public-facing profile: only fields a parent should see. Never select t.* here —
    // the teachers table holds ID numbers, police clearance and bank details.
    const teacherQuery = `
      SELECT 
        t.id, t.first_name, t.last_name, t.bio, t.lesson_price, t.lesson_duration_minutes, t.currency, t.timezone,
        t.lesson_price AS hourly_rate, t.created_at,
        COALESCE(
          json_agg(
            json_build_object(
              'institution', tq.institution,
              'qualification', tq.qualification,
              'year_completed', tq.year_completed
            )
          ) FILTER (WHERE tq.id IS NOT NULL),
          '[]'
        ) as qualifications,
        COALESCE(
          NULLIF(t.subjects, '{}'),
          ARRAY(SELECT DISTINCT subject FROM classes WHERE teacher_id = t.id AND subject IS NOT NULL)
        ) as subjects,
        (
          SELECT COUNT(*)
          FROM classes
          WHERE teacher_id = t.id AND status = 'completed'
        ) as total_classes,
        (
          SELECT AVG(rating)
          FROM teacher_interviews
          WHERE teacher_id = t.id AND status = 'completed'
        ) as average_rating
      FROM teachers t
      LEFT JOIN teacher_qualifications tq ON t.id = tq.teacher_id
      WHERE t.id = $1 AND t.status = 'approved'
      GROUP BY t.id
    `;

    const result = await query(teacherQuery, [teacherId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher not found' });
    }

    res.json(result.rows[0]);

  } catch (error) {
    console.error('Error fetching teacher profile:', error);
    res.status(500).json({ error: 'Failed to fetch teacher profile' });
  }
});

// Bookable slots on a date. ?tz=Australia/Sydney reads `date` as the viewer's day and labels slots in
// their time (each slot also has teacherLabel). Without tz, `date` and labels are in the teacher's timezone.
router.get('/teachers/:teacherId/availability', auth, async (req, res) => {
  try {
    const { date } = req.query;
    if (!time.isValidDate(date)) {
      return res.status(400).json({ error: 'Date parameter (YYYY-MM-DD) is required' });
    }
    const viewerTz = typeof req.query.tz === 'string' && time.isValidTimezone(req.query.tz) ? req.query.tz : null;
    const result = await availability.getSlotsForViewer(req.params.teacherId, date, viewerTz);
    if (!result) return res.status(404).json({ error: 'Teacher not found' });
    // availableSlots kept for older clients
    res.json({ ...result, availableSlots: result.slots.map(({ start, end }) => ({ start, end })) });
  } catch (error) {
    console.error('Error fetching teacher availability:', error);
    res.status(500).json({ error: 'Failed to fetch teacher availability' });
  }
});

// Weekly hours, for showing "Usually available" on a teacher's profile
router.get('/teachers/:teacherId/weekly-availability', async (req, res) => {
  try {
    const teacher = await availability.loadTeacher(req.params.teacherId);
    if (!teacher || teacher.status !== 'approved') return res.status(404).json({ error: 'Teacher not found' });
    const weekly = await availability.getWeekly(teacher.id);
    res.json({
      timezone: teacher.timezone || time.DEFAULT_TZ,
      usingDefault: weekly.usingDefault,
      windows: weekly.windows.map(w => ({ weekday: w.weekday, start: time.toHHMM(w.startMinute), end: time.toHHMM(w.endMinute) }))
    });
  } catch (error) {
    console.error('Error fetching weekly availability:', error);
    res.status(500).json({ error: 'Failed to fetch availability' });
  }
});

module.exports = router;
