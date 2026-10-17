// Pay-after-class billing with a saved card (Uber-style):
//   booking   -> payment row 'pending' against the parent's default card
//   ~24h prior -> Stripe: hold placed ('authorized'); PayFast has no holds
//   completed -> hold captured / card charged -> earning immediately 'available'
//   failure   -> payment 'failed', retried with backoff; parent can't book until settled
const { query, transaction, pool } = require('../db');
const ledger = require('./ledger');

const BILLING_LOCK_ID = 7461001;
const stripe = require('./payments/stripe');
const payfast = require('./payments/payfast');
const notifications = require('./notifications');
const money = require('./money');

const RETRY_BACKOFF_HOURS = [1, 24, 72];

// The parent's card for a charge in `currency`: their default card if its provider can charge
// that currency (PayFast cards are rand-only), otherwise their newest card that can.
async function getDefaultMethod(parentId, currency) {
  const result = await query(
    `SELECT * FROM payment_methods WHERE parent_id = $1 AND status = 'active'
     ORDER BY is_default DESC, created_at DESC`,
    [parentId]
  );
  if (!currency) return result.rows[0] || null;
  return result.rows.find(m => money.canCharge(m.provider, currency)) || null;
}

// Completed pay-after classes whose charge failed: the parent owes this money.
async function getOutstanding(parentId) {
  const result = await query(
    `SELECT p.id AS payment_id, p.amount, p.currency, p.last_charge_error, p.charge_attempts,
            p.next_charge_attempt_at, c.id AS class_id, c.subject, c.start_time,
            t.first_name || ' ' || t.last_name AS teacher_name
     FROM payments p
     JOIN classes c ON c.id = p.class_id
     JOIN teachers t ON t.id = p.teacher_id
     WHERE p.parent_id = $1 AND p.status = 'failed' AND c.billing_mode = 'pay_after' AND c.status = 'completed'
     ORDER BY c.start_time`,
    [parentId]
  );
  return result.rows;
}

const hasOutstandingDebt = async (parentId) => (await getOutstanding(parentId)).length > 0;

// Creates the (pending) payment row for a pay-after class at booking time.
async function createPayAfterPayment(client, { classRow, parentId, method }) {
  const rate = await ledger.getCommissionRate(client);
  const split = ledger.computeSplit(classRow.price_per_lesson, rate);
  const result = await client.query(
    `INSERT INTO payments (class_id, teacher_id, parent_id, amount, currency, payment_method, status,
                           commission_rate, platform_fee, teacher_amount, payment_method_id)
     VALUES ($1, $2, $3, $4, $10, $5, 'pending', $6, $7, $8, $9)
     RETURNING *`,
    [classRow.id, classRow.teacher_id, parentId, split.grossAmount, method.provider, rate,
      split.platformFee, split.teacherAmount, method.id, classRow.currency]
  );
  return result.rows[0];
}

async function loadCharge(paymentId) {
  const result = await query(
    `SELECT p.*, pm.provider AS method_provider, pm.provider_token, pm.status AS method_status,
            par.stripe_customer_id, c.subject, c.start_time, c.status AS class_status, c.billing_mode
     FROM payments p
     JOIN classes c ON c.id = p.class_id
     JOIN parents par ON par.id = p.parent_id
     LEFT JOIN payment_methods pm ON pm.id = p.payment_method_id
     WHERE p.id = $1`,
    [paymentId]
  );
  return result.rows[0];
}

// Places a card hold for an upcoming pay-after class (Stripe only).
async function placeHold(paymentId) {
  const p = await loadCharge(paymentId);
  if (!p || p.status !== 'pending' || p.method_provider !== 'stripe' || p.provider_transaction_id) return null;
  if (p.method_status !== 'active' || !stripe.isConfigured()) return null;
  try {
    const intent = await stripe.chargeSavedCard({
      amount: p.amount, currency: p.currency, customerId: p.stripe_customer_id,
      paymentMethodToken: p.provider_token, paymentId: p.id, classId: p.class_id, capture: false
    });
    await query(
      `UPDATE payments SET status = 'authorized', authorized_at = NOW(), provider_transaction_id = $2,
              last_charge_error = NULL WHERE id = $1 AND status = 'pending'`,
      [p.id, intent.id]
    );
    return intent;
  } catch (error) {
    // Not fatal: the class still goes ahead, and we charge again when it is completed.
    await query('UPDATE payments SET last_charge_error = $2 WHERE id = $1', [p.id, `Hold failed: ${error.message}`]);
    await ledger.logActivity(null, {
      action: 'card_hold_failed', entityType: 'payment', entityId: p.id, details: { error: error.message }
    });
    return null;
  }
}

async function recordChargeFailure(p, error) {
  const attempts = p.charge_attempts + 1;
  const maxAttempts = Number(await ledger.getSetting('max_charge_attempts', 4));
  const backoff = RETRY_BACKOFF_HOURS[Math.min(attempts - 1, RETRY_BACKOFF_HOURS.length - 1)];
  const next = attempts < maxAttempts ? new Date(Date.now() + backoff * 3600e3) : null;
  await query(
    `UPDATE payments SET status = 'failed', charge_attempts = $2, last_charge_error = $3, next_charge_attempt_at = $4
     WHERE id = $1`,
    [p.id, attempts, error.message.slice(0, 500), next]
  );
  await ledger.logActivity(null, {
    action: 'charge_failed', entityType: 'payment', entityId: p.id,
    details: { classId: p.class_id, attempt: attempts, error: error.message, nextAttemptAt: next }
  });
  notifications.chargeFailed(p.id, { attempt: attempts, final: !next });
  return { status: 'failed', error: error.message, nextAttemptAt: next };
}

// Charges a completed pay-after class. Safe to call repeatedly.
async function chargeCompletedClass(classId) {
  const row = (await query('SELECT id FROM payments WHERE class_id = $1', [classId])).rows[0];
  if (!row) return { status: 'no_payment' };
  const p = await loadCharge(row.id);
  if (p.billing_mode !== 'pay_after') return { status: 'not_pay_after' };
  if (p.status === 'completed') return { status: 'completed' };
  if (p.class_status !== 'completed') return { status: 'class_not_completed' };
  if (!p.provider_token || p.method_status !== 'active') {
    return recordChargeFailure(p, new Error('No active saved card'));
  }

  try {
    let providerTransactionId;
    let providerReference;
    if (p.method_provider === 'stripe') {
      let intent;
      if (p.status === 'authorized' && p.provider_transaction_id) {
        try {
          intent = await stripe.captureHold(p.provider_transaction_id);
        } catch (captureError) {
          // Holds expire after ~7 days; fall back to a fresh charge
          intent = null;
        }
      }
      if (!intent) {
        intent = await stripe.chargeSavedCard({
          amount: p.amount, currency: p.currency, customerId: p.stripe_customer_id,
          paymentMethodToken: p.provider_token, paymentId: p.id, classId: p.class_id, capture: true
        });
      }
      if (intent.status !== 'succeeded') throw new Error(`Card charge not completed (${intent.status})`);
      providerTransactionId = intent.id;
    } else {
      if (p.currency !== 'ZAR') throw new Error(`PayFast cards can only be charged in ZAR, not ${p.currency}`);
      const charge = await payfast.chargeToken({
        token: p.provider_token, amount: p.amount, itemName: `TaalimX lesson: ${p.subject}`, paymentId: p.id
      });
      providerReference = charge.reference;
    }

    await query('UPDATE payments SET charge_attempts = charge_attempts + 1, last_charge_error = NULL, next_charge_attempt_at = NULL WHERE id = $1', [p.id]);
    await transaction(client => ledger.markPaymentCompleted(client, p.id, {
      providerTransactionId, providerReference, amountPaid: p.amount
    }));
    return { status: 'completed' };
  } catch (error) {
    return recordChargeFailure(p, error);
  }
}

// Releases a card hold when a pay-after class is cancelled before it happens.
async function releaseForCancelledClass(classId) {
  const p = (await query(
    `SELECT * FROM payments WHERE class_id = $1 AND status IN ('pending', 'authorized')`, [classId]
  )).rows[0];
  if (!p) return;
  if (p.status === 'authorized' && p.payment_method === 'stripe' && p.provider_transaction_id) {
    await stripe.releaseHold(p.provider_transaction_id).catch(err =>
      console.error(`Failed to release hold for payment ${p.id}:`, err.message));
  }
  await query(`UPDATE payments SET status = 'cancelled' WHERE id = $1`, [p.id]);
}

// Lets a parent settle a failed charge with their (new) default card.
async function retryWithDefaultCard(paymentId, parentId) {
  const currency = (await query('SELECT currency FROM payments WHERE id = $1 AND parent_id = $2', [paymentId, parentId])).rows[0]?.currency;
  const method = await getDefaultMethod(parentId, currency);
  if (!method) throw new Error(currency ? `Add a card that can pay in ${currency} first` : 'Add a card first');
  await query(
    `UPDATE payments SET payment_method_id = $2, payment_method = $3, provider_transaction_id = NULL
     WHERE id = $1 AND parent_id = $4 AND status = 'failed'`,
    [paymentId, method.id, method.provider, parentId]
  );
  const classId = (await query('SELECT class_id FROM payments WHERE id = $1', [paymentId])).rows[0]?.class_id;
  return chargeCompletedClass(classId);
}

// ---------- Scheduled jobs ----------

async function placeUpcomingHolds() {
  const hours = Number(await ledger.getSetting('hold_hours_before_class', 24));
  const due = await query(
    `SELECT p.id FROM payments p JOIN classes c ON c.id = p.class_id
     WHERE c.billing_mode = 'pay_after' AND c.status = 'confirmed' AND p.status = 'pending'
       AND p.payment_method = 'stripe' AND p.provider_transaction_id IS NULL
       AND c.start_time <= NOW() + ($1 || ' hours')::interval AND c.start_time > NOW() - INTERVAL '1 hour'`,
    [String(hours)]
  );
  for (const { id } of due.rows) await placeHold(id);
  return due.rows.length;
}

async function retryDueCharges() {
  const due = await query(
    `SELECT p.class_id FROM payments p JOIN classes c ON c.id = p.class_id
     WHERE p.status = 'failed' AND c.billing_mode = 'pay_after' AND c.status = 'completed'
       AND p.next_charge_attempt_at IS NOT NULL AND p.next_charge_attempt_at <= NOW()`
  );
  for (const { class_id: classId } of due.rows) await chargeCompletedClass(classId);
  return due.rows.length;
}

let timer;
function startScheduler(intervalMs = 10 * 60 * 1000) {
  if (timer) return;
  // Advisory lock so only one API instance runs billing jobs at a time
  const tick = async () => {
    const client = await pool.connect();
    try {
      const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS locked', [BILLING_LOCK_ID]);
      if (!rows[0].locked) return;
      try {
        // Book weekly series first so new lessons inside the hold window get their holds this tick
        await require('./booking').extendAllSeries();
        await placeUpcomingHolds();
        await retryDueCharges();
      } finally {
        await client.query('SELECT pg_advisory_unlock($1)', [BILLING_LOCK_ID]);
      }
    } catch (error) {
      console.error('Billing scheduler error:', error.message);
    } finally {
      client.release();
    }
  };
  timer = setInterval(tick, intervalMs);
  timer.unref();
  setTimeout(tick, 5000).unref();
}

module.exports = {
  getDefaultMethod, getOutstanding, hasOutstandingDebt, createPayAfterPayment, placeHold,
  chargeCompletedClass, releaseForCancelledClass, retryWithDefaultCard,
  placeUpcomingHolds, retryDueCharges, startScheduler
};
