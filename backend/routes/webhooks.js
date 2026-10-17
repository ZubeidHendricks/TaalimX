// Provider webhooks. Mounted in index.js BEFORE express.json() because Stripe
// signature verification needs the untouched raw body.
const express = require('express');
const { query, transaction } = require('../db');
const payfast = require('../services/payments/payfast');
const stripeProvider = require('../services/payments/stripe');
const ledger = require('../services/ledger');
const classroom = require('../services/classroom');

const router = express.Router();

// Returns false if this event was already handled (providers retry deliveries).
async function claimEvent(eventId, eventType) {
  const result = await query(
    `INSERT INTO processed_webhooks (event_id, event_type) VALUES ($1, $2)
     ON CONFLICT (event_id) DO NOTHING RETURNING id`,
    [eventId, eventType]
  );
  return result.rows.length > 0;
}

async function releaseEvent(eventId) {
  await query('DELETE FROM processed_webhooks WHERE event_id = $1', [eventId]);
}

// A provider confirmed a saved card: activate it and make it the default if it's the first.
async function activatePaymentMethod({ paymentMethodId, status, token, brand, last4, expMonth, expYear }) {
  if (status !== 'completed' || !token) {
    await query(`UPDATE payment_methods SET status = 'failed' WHERE id = $1 AND status = 'pending'`, [paymentMethodId]);
    return;
  }
  await transaction(async (client) => {
    const row = (await client.query(
      `UPDATE payment_methods SET status = 'active', provider_token = $2, brand = $3, last4 = $4,
              exp_month = $5, exp_year = $6
       WHERE id = $1 AND status = 'pending' RETURNING parent_id`,
      [paymentMethodId, token, brand || 'Card', last4 || null, expMonth || null, expYear || null]
    )).rows[0];
    if (!row) return;
    await client.query(
      `UPDATE payment_methods SET is_default = TRUE WHERE id = $1
       AND NOT EXISTS (SELECT 1 FROM payment_methods WHERE parent_id = $2 AND status = 'active' AND is_default)`,
      [paymentMethodId, row.parent_id]
    );
  });
}

async function applyPaymentOutcome({ paymentId, status, amountPaid, providerReference, providerTransactionId }) {
  if (status === 'completed') {
    await transaction(client => ledger.markPaymentCompleted(client, paymentId, {
      amountPaid, providerReference, providerTransactionId
    }));
  } else if (status === 'failed' || status === 'cancelled') {
    await transaction(client => ledger.markPaymentFailed(client, paymentId, status));
  }
}

// PayFast ITN — application/x-www-form-urlencoded. PayFast expects a fast 200.
router.post('/payfast', express.urlencoded({ extended: false }), async (req, res) => {
  let event;
  try {
    event = await payfast.parseNotification(req.body);
  } catch (error) {
    console.warn('Rejected PayFast ITN:', error.message);
    return res.status(400).send('Invalid notification');
  }

  try {
    if (!(await claimEvent(event.eventId, 'payfast_itn'))) return res.status(200).send('OK');
    try {
      if (event.kind === 'payment_method') await activatePaymentMethod(event);
      else await applyPaymentOutcome(event);
    } catch (error) {
      await releaseEvent(event.eventId);
      throw error;
    }
    res.status(200).send('OK');
  } catch (error) {
    console.error('PayFast ITN processing error:', error);
    res.status(500).send('Error');
  }
});

router.post('/stripe', express.raw({ type: 'application/json' }), async (req, res) => {
  let event;
  try {
    event = stripeProvider.constructEvent(req.body, req.headers['stripe-signature']);
  } catch (error) {
    console.warn('Rejected Stripe webhook:', error.message);
    return res.status(400).send(`Webhook Error: ${error.message}`);
  }

  try {
    if (!(await claimEvent(event.id, event.type))) return res.json({ received: true });

    try {
      const object = event.data.object;
      switch (event.type) {
        case 'checkout.session.completed':
          if (object.mode === 'setup') {
            const card = await stripeProvider.describeSetupSession(object);
            await activatePaymentMethod({
              paymentMethodId: parseInt(object.metadata.payment_method_row_id, 10),
              status: 'completed', ...card
            });
            break;
          }
        // falls through
        case 'checkout.session.async_payment_succeeded':
          if (object.payment_status === 'paid') {
            await applyPaymentOutcome({
              paymentId: parseInt(object.metadata.payment_id, 10),
              status: 'completed',
              amountPaid: (object.amount_total / 100).toFixed(2),
              providerReference: object.id,
              providerTransactionId: object.payment_intent
            });
          }
          break;
        case 'checkout.session.expired':
        case 'checkout.session.async_payment_failed':
          if (object.mode === 'setup') {
            await activatePaymentMethod({
              paymentMethodId: parseInt(object.metadata.payment_method_row_id, 10), status: 'failed'
            });
            break;
          }
          if (!object.metadata?.payment_id) break;
          await applyPaymentOutcome({
            paymentId: parseInt(object.metadata.payment_id, 10),
            status: event.type.endsWith('expired') ? 'cancelled' : 'failed'
          });
          break;
        case 'account.updated':
          await query(
            'UPDATE teachers SET stripe_payouts_enabled = $1 WHERE stripe_account_id = $2',
            [Boolean(object.payouts_enabled && object.capabilities?.transfers === 'active'), object.id]
          );
          break;
        default:
          break;
      }
    } catch (error) {
      await releaseEvent(event.id);
      throw error;
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook processing error:', error);
    res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// LiveKit room events -> class attendance (evidence that the lesson happened)
router.post('/livekit', express.raw({ type: '*/*' }), async (req, res) => {
  let event;
  try {
    event = await classroom.receiveWebhook(req.body.toString('utf8'), req.get('Authorization'));
  } catch (error) {
    console.warn('Rejected LiveKit webhook:', error.message);
    return res.status(401).send('Invalid signature');
  }
  try {
    if (event.id && !(await claimEvent(`livekit_${event.id}`, `livekit_${event.event}`))) return res.send('ok');
    await classroom.recordWebhookEvent(event);
    res.send('ok');
  } catch (error) {
    if (event.id) await releaseEvent(`livekit_${event.id}`);
    console.error('LiveKit webhook processing error:', error);
    res.status(500).send('error');
  }
});

module.exports = router;
