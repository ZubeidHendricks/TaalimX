const express = require('express');
const Joi = require('joi');
const { query, transaction } = require('../db');
const { auth, authorize } = require('../middleware/auth');
const { availableProviders, getProvider } = require('../services/payments');
const paypal = require('../services/payments/paypal');
const ledger = require('../services/ledger');

const router = express.Router();

const checkoutSchema = Joi.object({
  classId: Joi.number().integer().required(),
  provider: Joi.string().valid('payfast', 'stripe', 'paypal').required()
});

async function getParent(userId) {
  const result = await query(
    `SELECT p.*, u.email AS user_email FROM parents p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
    [userId]
  );
  return result.rows[0];
}

// ?currency=EGP limits the list to providers that can charge that currency
router.get('/providers', auth, async (req, res) => {
  try {
    const currency = typeof req.query.currency === 'string' ? req.query.currency.toUpperCase() : undefined;
    res.json(await availableProviders(currency));
  } catch (error) {
    console.error('Error listing payment providers:', error);
    res.status(500).json({ error: 'Failed to load payment options' });
  }
});

// Starts a payment for a booked class with the chosen provider.
router.post('/', auth, authorize('parent'), async (req, res) => {
  try {
    const { error, value } = checkoutSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    const parent = await getParent(req.user.id);
    if (!parent) return res.status(404).json({ error: 'Parent profile not found' });

    const classResult = await query(
      `SELECT c.*, s.parent_id, t.first_name AS teacher_first_name, t.last_name AS teacher_last_name
       FROM classes c
       JOIN students s ON s.id = c.student_id
       JOIN teachers t ON t.id = c.teacher_id
       WHERE c.id = $1`,
      [value.classId]
    );
    const classData = classResult.rows[0];
    if (!classData || classData.parent_id !== parent.id) {
      return res.status(404).json({ error: 'Class not found' });
    }
    // Prepay a booked class, or settle a pay-after class whose card charge failed
    const existing = (await query('SELECT status FROM payments WHERE class_id = $1', [classData.id])).rows[0];
    const settlingFailedCharge = classData.billing_mode === 'pay_after' && existing?.status === 'failed';
    if (classData.status !== 'scheduled' && !settlingFailedCharge) {
      return res.status(409).json({ error: `This class is already ${classData.status}` });
    }

    const enabled = (await availableProviders(classData.currency)).map(p => p.id);
    if (!enabled.includes(value.provider)) {
      return res.status(400).json({ error: `That payment method can't take payments in ${classData.currency}` });
    }

    const rate = await ledger.getCommissionRate();
    const split = ledger.computeSplit(classData.price_per_lesson, rate);

    // One payment row per class; a new attempt (or a different provider) reuses it.
    const paymentResult = await query(
      `INSERT INTO payments (class_id, teacher_id, parent_id, amount, currency, payment_method, status,
                             commission_rate, platform_fee, teacher_amount, provider_reference)
       VALUES ($1, $2, $3, $4, $9, $5, 'pending', $6, $7, $8, NULL)
       ON CONFLICT (class_id) DO UPDATE
         SET payment_method = EXCLUDED.payment_method, status = 'pending', amount = EXCLUDED.amount,
             currency = EXCLUDED.currency,
             commission_rate = EXCLUDED.commission_rate, platform_fee = EXCLUDED.platform_fee,
             teacher_amount = EXCLUDED.teacher_amount, provider_reference = NULL, updated_at = NOW()
         WHERE payments.status <> 'completed'
       RETURNING *`,
      [classData.id, classData.teacher_id, parent.id, split.grossAmount, value.provider,
        rate, split.platformFee, split.teacherAmount, classData.currency]
    );
    if (!paymentResult.rows.length) {
      return res.status(409).json({ error: 'This class has already been paid for' });
    }
    const payment = paymentResult.rows[0];

    const checkout = await getProvider(value.provider).createCheckout({
      payment,
      classData,
      parent: { ...parent, email: parent.email || parent.user_email }
    });

    if (checkout.providerReference) {
      await query('UPDATE payments SET provider_reference = $1 WHERE id = $2', [checkout.providerReference, payment.id]);
      if (value.provider === 'paypal') {
        await query('UPDATE payments SET paypal_order_id = $1 WHERE id = $2', [checkout.providerReference, payment.id]);
      }
    }

    res.json({
      paymentId: payment.id,
      amount: payment.amount,
      currency: payment.currency,
      provider: value.provider,
      checkout: { type: checkout.type, url: checkout.url, action: checkout.action, fields: checkout.fields }
    });
  } catch (error) {
    console.error('Checkout error:', error);
    res.status(500).json({ error: 'Failed to start payment' });
  }
});

// PayPal returns the parent to our site with ?token=<orderId>; we capture server-side.
router.post('/paypal/capture', auth, authorize('parent'), async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId) return res.status(400).json({ error: 'orderId is required' });

    const parent = await getParent(req.user.id);
    const paymentResult = await query(
      `SELECT * FROM payments WHERE payment_method = 'paypal' AND provider_reference = $1`,
      [orderId]
    );
    const payment = paymentResult.rows[0];
    if (!payment || !parent || payment.parent_id !== parent.id) {
      return res.status(404).json({ error: 'Payment not found' });
    }
    if (payment.status === 'completed') return res.json({ status: 'completed' });

    const capture = await paypal.captureOrder(orderId);
    if (capture.status !== 'COMPLETED') {
      return res.status(402).json({ error: 'PayPal did not complete the payment', status: capture.status });
    }

    await transaction(client => ledger.markPaymentCompleted(client, payment.id, {
      providerTransactionId: capture.captureId,
      amountPaid: capture.amount
    }));
    await query('UPDATE payments SET paypal_payment_id = $1 WHERE id = $2', [capture.captureId, payment.id]);

    res.json({ status: 'completed' });
  } catch (error) {
    console.error('PayPal capture error:', error);
    res.status(500).json({ error: 'Failed to capture PayPal payment' });
  }
});

// Lets the success page poll until the provider's webhook has confirmed the payment.
router.get('/status/:classId', auth, authorize('parent'), async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    const result = await query(
      `SELECT p.id, p.status, p.amount, p.currency, p.payment_method, c.status AS class_status, c.subject, c.start_time
       FROM payments p JOIN classes c ON c.id = p.class_id
       WHERE p.class_id = $1 AND p.parent_id = $2`,
      [req.params.classId, parent ? parent.id : null]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Payment not found' });
    res.json(result.rows[0]);
  } catch (error) {
    console.error('Payment status error:', error);
    res.status(500).json({ error: 'Failed to fetch payment status' });
  }
});

module.exports = router;
