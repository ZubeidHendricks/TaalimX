const express = require('express');
const { query, transaction } = require('../db');
const ledger = require('../services/ledger');
const { auth, authorize } = require('../middleware/auth');
const {
  verifyPayPalWebhook,
  webhookRateLimit,
  webhookSecurity,
  validateWebhookEvent,
  webhookIdempotency,
  webhookErrorHandler
} = require('../middleware/webhook-verification');

const router = express.Router();

// PayPal webhook handler
router.post('/webhook', 
  webhookRateLimit,
  webhookSecurity,
  express.raw({ type: 'application/json' }),
  verifyPayPalWebhook,
  validateWebhookEvent,
  webhookIdempotency,
  async (req, res) => {
    try {
      const { event_type, resource } = req.body;

      console.log(`Processing PayPal webhook: ${event_type}`, {
        resourceId: resource.id,
        status: resource.status
      });

      switch (event_type) {
        case 'PAYMENT.CAPTURE.COMPLETED':
          await handlePaymentCaptureCompleted(resource);
          break;

        case 'PAYMENT.CAPTURE.DENIED':
          await handlePaymentCaptureDenied(resource);
          break;

        case 'BILLING.SUBSCRIPTION.ACTIVATED':
          await handleSubscriptionActivated(resource);
          break;

        case 'BILLING.SUBSCRIPTION.CANCELLED':
          await handleSubscriptionCancelled(resource);
          break;

        case 'PAYMENT.SALE.COMPLETED':
          await handleSubscriptionPaymentCompleted(resource);
          break;

        default:
          console.log(`Unhandled webhook event type: ${event_type}`);
      }

      res.status(200).json({ received: true });

    } catch (error) {
      console.error('Webhook processing error:', error);
      webhookErrorHandler(error, req, res);
    }
  }
);

// Webhook event handlers. custom_id is our payment id (set by services/payments/paypal.js).
const handlePaymentCaptureCompleted = async (resource) => {
  const paymentId = parseInt(resource.custom_id || resource.purchase_units?.[0]?.custom_id, 10);
  if (!paymentId) return;
  await transaction(client => ledger.markPaymentCompleted(client, paymentId, {
    providerTransactionId: resource.id,
    amountPaid: resource.amount?.value
  }));
};

const handlePaymentCaptureDenied = async (resource) => {
  const paymentId = parseInt(resource.custom_id || resource.purchase_units?.[0]?.custom_id, 10);
  if (!paymentId) return;
  await transaction(client => ledger.markPaymentFailed(client, paymentId, 'failed'));
};

const handleSubscriptionActivated = async (resource) => {
  await query(
    `UPDATE subscriptions 
     SET status = 'active', activated_at = NOW()
     WHERE paypal_subscription_id = $1`,
    [resource.id]
  );
};

const handleSubscriptionCancelled = async (resource) => {
  await query(
    `UPDATE subscriptions 
     SET status = 'cancelled', cancelled_at = NOW()
     WHERE paypal_subscription_id = $1`,
    [resource.id]
  );
};

const handleSubscriptionPaymentCompleted = async (resource) => {
  // Find subscription by billing agreement ID or subscription ID
  const subscriptionResult = await query(
    'SELECT id FROM subscriptions WHERE paypal_subscription_id = $1',
    [resource.billing_agreement_id || resource.id]
  );

  if (subscriptionResult.rows.length > 0) {
    await query(
      `INSERT INTO subscription_payments (subscription_id, paypal_payment_id, amount, payment_date, status)
       VALUES ($1, $2, $3, NOW(), 'completed')`,
      [subscriptionResult.rows[0].id, resource.id, parseFloat(resource.amount.total)]
    );
  }
};

// Get payment history (for teachers)
router.get('/history', auth, authorize('teacher'), async (req, res) => {
  try {
    const { startDate, endDate, status, page = 1, limit = 20 } = req.query;

    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let queryText = `
      SELECT p.*, c.subject, c.start_time, c.end_time,
             s.first_name as student_first_name, s.last_name as student_last_name,
             par.first_name as parent_first_name, par.last_name as parent_last_name
      FROM payments p
      JOIN classes c ON p.class_id = c.id
      JOIN students s ON c.student_id = s.id
      JOIN parents par ON s.parent_id = par.id
      WHERE p.teacher_id = $1
    `;

    const queryParams = [teacherId];
    let paramIndex = 2;

    if (startDate) {
      queryText += ` AND p.payment_date >= $${paramIndex}`;
      queryParams.push(startDate);
      paramIndex++;
    }

    if (endDate) {
      queryText += ` AND p.payment_date <= $${paramIndex}`;
      queryParams.push(endDate);
      paramIndex++;
    }

    if (status) {
      queryText += ` AND p.status = $${paramIndex}`;
      queryParams.push(status);
      paramIndex++;
    }

    queryText += ` ORDER BY p.payment_date DESC LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
    queryParams.push(parseInt(limit), offset);

    const result = await query(queryText, queryParams);

    // Get total count for pagination
    let countQuery = `
      SELECT COUNT(*) as total
      FROM payments p
      JOIN classes c ON p.class_id = c.id
      WHERE p.teacher_id = $1
    `;
    const countParams = [teacherId];
    let countParamIndex = 2;

    if (startDate) {
      countQuery += ` AND p.payment_date >= $${countParamIndex}`;
      countParams.push(startDate);
      countParamIndex++;
    }

    if (endDate) {
      countQuery += ` AND p.payment_date <= $${countParamIndex}`;
      countParams.push(endDate);
      countParamIndex++;
    }

    if (status) {
      countQuery += ` AND p.status = $${countParamIndex}`;
      countParams.push(status);
    }

    const countResult = await query(countQuery, countParams);
    const total = parseInt(countResult.rows[0].total);

    res.json({
      payments: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        totalPages: Math.ceil(total / parseInt(limit))
      }
    });

  } catch (error) {
    console.error('Error fetching payment history:', error);
    res.status(500).json({ error: 'Failed to fetch payment history' });
  }
});

// Get payment summary (for teachers)
router.get('/summary', auth, authorize('teacher'), async (req, res) => {
  try {
    // Get teacher ID
    const teacherResult = await query(
      'SELECT id FROM teachers WHERE user_id = $1',
      [req.user.id]
    );

    if (teacherResult.rows.length === 0) {
      return res.status(404).json({ error: 'Teacher profile not found' });
    }

    const teacherId = teacherResult.rows[0].id;

    const result = await query(
      `SELECT 
        COUNT(*) FILTER (WHERE status = 'completed') as completed_payments,
        COUNT(*) FILTER (WHERE status = 'pending') as pending_payments,
        COUNT(*) FILTER (WHERE status = 'failed') as failed_payments,
        COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0) as total_earned,
        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) as total_pending,
        DATE_TRUNC('month', CURRENT_DATE) as current_month,
        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND payment_date >= DATE_TRUNC('month', CURRENT_DATE)), 0) as current_month_earned,
        COALESCE(AVG(amount) FILTER (WHERE status = 'completed'), 0) as avg_payment_amount
      FROM payments
      WHERE teacher_id = $1`,
      [teacherId]
    );

    // Get recent payment trend (last 6 months)
    const trendResult = await query(
      `SELECT 
        DATE_TRUNC('month', payment_date) as month,
        COUNT(*) as payment_count,
        SUM(amount) as total_amount
      FROM payments
      WHERE teacher_id = $1 AND status = 'completed'
        AND payment_date >= DATE_TRUNC('month', CURRENT_DATE) - INTERVAL '6 months'
      GROUP BY DATE_TRUNC('month', payment_date)
      ORDER BY month`,
      [teacherId]
    );

    res.json({
      summary: result.rows[0],
      monthlyTrend: trendResult.rows
    });

  } catch (error) {
    console.error('Error fetching payment summary:', error);
    res.status(500).json({ error: 'Failed to fetch payment summary' });
  }
});

// Get payment details by ID
router.get('/:paymentId', auth, async (req, res) => {
  try {
    const { paymentId } = req.params;

    const result = await query(
      `SELECT p.*, c.subject, c.start_time, c.end_time,
              s.first_name as student_first_name, s.last_name as student_last_name,
              t.first_name as teacher_first_name, t.last_name as teacher_last_name,
              par.first_name as parent_first_name, par.last_name as parent_last_name
       FROM payments p
       JOIN classes c ON p.class_id = c.id
       JOIN students s ON c.student_id = s.id
       JOIN teachers t ON c.teacher_id = t.id
       JOIN parents par ON s.parent_id = par.id
       WHERE p.id = $1`,
      [paymentId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const payment = result.rows[0];

    // Check authorization
    if (req.user.role === 'teacher') {
      const teacherResult = await query(
        'SELECT id FROM teachers WHERE user_id = $1',
        [req.user.id]
      );
      if (teacherResult.rows.length === 0 || teacherResult.rows[0].id !== payment.teacher_id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    } else if (req.user.role === 'parent') {
      const parentResult = await query(
        'SELECT id FROM parents WHERE user_id = $1',
        [req.user.id]
      );
      if (parentResult.rows.length === 0 || parentResult.rows[0].id !== payment.parent_id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    } else if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Access denied' });
    }

    res.json(payment);

  } catch (error) {
    console.error('Error fetching payment details:', error);
    res.status(500).json({ error: 'Failed to fetch payment details' });
  }
});

module.exports = router;