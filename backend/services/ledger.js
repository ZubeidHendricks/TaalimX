// Marketplace ledger: parent pays the platform -> earning is "held" ->
// teacher completes the class -> earning becomes "available" -> admin pays out.
// Every function that takes `client` must run inside db.transaction().
const { query } = require('../db');

const toCents = (amount) => Math.round(Number(amount) * 100);
const fromCents = (cents) => (cents / 100).toFixed(2);

async function getSetting(key, fallback, client) {
  const runner = client || { query };
  const result = await runner.query('SELECT value FROM platform_settings WHERE key = $1', [key]);
  return result.rows.length ? result.rows[0].value : fallback;
}

async function getCommissionRate(client) {
  const rate = Number(await getSetting('commission_rate', 0.1, client));
  if (!(rate >= 0 && rate < 1)) throw new Error('Invalid commission_rate setting');
  return rate;
}

function computeSplit(amount, rate) {
  const gross = toCents(amount);
  const fee = Math.round(gross * rate);
  return {
    grossAmount: fromCents(gross),
    platformFee: fromCents(fee),
    teacherAmount: fromCents(gross - fee)
  };
}

async function logActivity(runner, { userId = null, action, entityType, entityId, details }) {
  await (runner || { query }).query(
    `INSERT INTO activity_log (user_id, action, entity_type, entity_id, details)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, action, entityType, entityId, details ? JSON.stringify(details) : null]
  );
}

// Called by every provider's webhook once the money has actually been received.
// Idempotent: a repeated notification for an already-completed payment is a no-op.
async function markPaymentCompleted(client, paymentId, { providerReference, providerTransactionId, amountPaid } = {}) {
  const paymentResult = await client.query('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [paymentId]);
  const payment = paymentResult.rows[0];
  if (!payment) throw new Error(`Payment ${paymentId} not found`);
  if (payment.status === 'completed') {
    // Same payment confirmed again by a *different* provider transaction: the parent paid
    // twice (e.g. abandoned PayFast, then paid by card, then the PayFast ITN arrived).
    const reference = providerReference || providerTransactionId;
    if (reference && reference !== payment.provider_reference && reference !== payment.provider_transaction_id) {
      await logActivity(client, {
        action: 'refund_due',
        entityType: 'payment',
        entityId: payment.id,
        details: { reason: 'duplicate_payment', duplicateReference: reference, amount: amountPaid ?? payment.amount }
      });
    }
    return { payment, alreadyCompleted: true };
  }

  if (amountPaid !== undefined && toCents(amountPaid) !== toCents(payment.amount)) {
    throw new Error(`Amount mismatch for payment ${paymentId}: expected ${payment.amount}, got ${amountPaid}`);
  }

  const updated = await client.query(
    `UPDATE payments
     SET status = 'completed', payment_date = NOW(),
         provider_reference = COALESCE($2, provider_reference),
         provider_transaction_id = COALESCE($3, provider_transaction_id)
     WHERE id = $1
     RETURNING *`,
    [paymentId, providerReference || null, providerTransactionId || null]
  );

  const classResult = await client.query(
    `UPDATE classes SET status = CASE WHEN status = 'scheduled' THEN 'confirmed' ELSE status END
     WHERE id = $1 RETURNING status`,
    [payment.class_id]
  );
  // Money can arrive after the class was cancelled (the provider's notification was in flight).
  const classCancelled = classResult.rows[0]?.status === 'cancelled';
  // Pay-after-class (card on file) is charged once the class is already completed,
  // so the teacher's share is immediately available for payout.
  const classCompleted = classResult.rows[0]?.status === 'completed';
  const earningStatus = classCancelled ? 'reversed' : classCompleted ? 'available' : 'held';

  await client.query(
    `INSERT INTO teacher_earnings (teacher_id, class_id, payment_id, gross_amount, commission_amount, net_amount, status, available_at, currency)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     ON CONFLICT (payment_id) DO NOTHING`,
    [payment.teacher_id, payment.class_id, payment.id, payment.amount, payment.platform_fee, payment.teacher_amount,
      earningStatus, classCompleted ? new Date() : null, payment.currency]
  );

  if (classCancelled) {
    await logActivity(client, {
      action: 'refund_due',
      entityType: 'payment',
      entityId: payment.id,
      details: { reason: 'paid_after_cancellation', classId: payment.class_id, amount: payment.amount }
    });
  }

  await logActivity(client, {
    action: 'payment_completed',
    entityType: 'payment',
    entityId: payment.id,
    details: { provider: payment.payment_method, amount: payment.amount, classId: payment.class_id }
  });

  return { payment: updated.rows[0], alreadyCompleted: false };
}

async function markPaymentFailed(client, paymentId, status = 'failed') {
  await client.query(
    `UPDATE payments SET status = $2 WHERE id = $1 AND status = 'pending'`,
    [paymentId, status]
  );
}

// Teacher marks the class done: the held earning becomes available for payout.
async function releaseEarningForClass(client, classId, userId) {
  const result = await client.query(
    `UPDATE teacher_earnings SET status = 'available', available_at = NOW()
     WHERE class_id = $1 AND status = 'held'
     RETURNING *`,
    [classId]
  );
  if (result.rows.length) {
    await logActivity(client, {
      userId,
      action: 'earning_released',
      entityType: 'class',
      entityId: classId,
      details: { earningId: result.rows[0].id, netAmount: result.rows[0].net_amount }
    });
  }
  return result.rows[0] || null;
}

// A paid class was cancelled: the teacher will not be paid; the parent is owed a refund.
async function reverseEarningForClass(client, classId, userId, reason) {
  const result = await client.query(
    `UPDATE teacher_earnings SET status = 'reversed'
     WHERE class_id = $1 AND status IN ('held', 'available') AND payout_id IS NULL
     RETURNING *`,
    [classId]
  );
  if (result.rows.length) {
    await logActivity(client, {
      userId,
      action: 'refund_due',
      entityType: 'class',
      entityId: classId,
      details: { earningId: result.rows[0].id, grossAmount: result.rows[0].gross_amount, reason }
    });
  }
  return result.rows[0] || null;
}

// Available balance per teacher and currency (earnings not yet attached to any payout).
// A teacher who changed currency can have one row per currency.
async function getAvailableBalances(teacherId) {
  const params = [];
  let filter = '';
  if (teacherId) {
    params.push(teacherId);
    filter = 'AND t.id = $1';
  }
  const result = await query(
    `SELECT t.id AS teacher_id, t.first_name, t.last_name, t.email,
            t.bank_name, t.bank_account_holder, t.bank_account_number, t.bank_branch_code,
            t.bank_country, t.bank_swift, t.stripe_account_id, t.stripe_payouts_enabled,
            e.currency,
            COUNT(e.id)::int AS earnings_count,
            COALESCE(SUM(e.net_amount), 0) AS available_amount
     FROM teachers t
     JOIN teacher_earnings e ON e.teacher_id = t.id AND e.status = 'available' AND e.payout_id IS NULL
     WHERE 1 = 1 ${filter}
     GROUP BY t.id, e.currency
     ORDER BY e.currency, available_amount DESC`,
    params
  );
  return result.rows;
}

// Groups a teacher's available earnings in one currency into a single pending payout.
// Without `currency`, uses the oldest currency that has a balance (call again for the next one).
async function createPayoutForTeacher(client, teacherId, { method, createdBy, currency }) {
  const earnings = await client.query(
    `SELECT id, net_amount, currency FROM teacher_earnings
     WHERE teacher_id = $1 AND status = 'available' AND payout_id IS NULL
       AND currency = COALESCE($2, (SELECT currency FROM teacher_earnings
                                    WHERE teacher_id = $1 AND status = 'available' AND payout_id IS NULL
                                    ORDER BY id LIMIT 1))
     FOR UPDATE`,
    [teacherId, currency || null]
  );
  if (!earnings.rows.length) return null;
  const payoutCurrency = earnings.rows[0].currency;

  const totalCents = earnings.rows.reduce((sum, e) => sum + toCents(e.net_amount), 0);
  const payout = await client.query(
    `INSERT INTO payouts (teacher_id, amount, method, status, created_by, currency)
     VALUES ($1, $2, $3, 'pending', $4, $5)
     RETURNING *`,
    [teacherId, fromCents(totalCents), method, createdBy, payoutCurrency]
  );
  await client.query(
    'UPDATE teacher_earnings SET payout_id = $1 WHERE id = ANY($2::int[])',
    [payout.rows[0].id, earnings.rows.map(e => e.id)]
  );
  await logActivity(client, {
    userId: createdBy,
    action: 'payout_created',
    entityType: 'payout',
    entityId: payout.rows[0].id,
    details: { teacherId, amount: payout.rows[0].amount, currency: payoutCurrency, method, earnings: earnings.rows.length }
  });
  return payout.rows[0];
}

async function markPayoutPaid(client, payoutId, { reference, processedBy, stripeTransferId } = {}) {
  const payout = await client.query(
    `UPDATE payouts
     SET status = 'paid', reference = COALESCE($2, reference), stripe_transfer_id = COALESCE($4, stripe_transfer_id),
         processed_by = $3, processed_at = NOW()
     WHERE id = $1 AND status IN ('pending', 'processing')
     RETURNING *`,
    [payoutId, reference || null, processedBy || null, stripeTransferId || null]
  );
  if (!payout.rows.length) return null;
  await client.query(`UPDATE teacher_earnings SET status = 'paid_out' WHERE payout_id = $1`, [payoutId]);
  await logActivity(client, {
    userId: processedBy,
    action: 'payout_paid',
    entityType: 'payout',
    entityId: payoutId,
    details: { reference, amount: payout.rows[0].amount }
  });
  return payout.rows[0];
}

// Failed or cancelled payouts release their earnings back to the available balance.
async function markPayoutFailed(client, payoutId, { reason, processedBy, status = 'failed' } = {}) {
  const payout = await client.query(
    `UPDATE payouts SET status = $2, failure_reason = $3, processed_by = $4, processed_at = NOW()
     WHERE id = $1 AND status IN ('pending', 'processing')
     RETURNING *`,
    [payoutId, status, reason || null, processedBy || null]
  );
  if (!payout.rows.length) return null;
  await client.query(`UPDATE teacher_earnings SET payout_id = NULL WHERE payout_id = $1`, [payoutId]);
  await logActivity(client, {
    userId: processedBy,
    action: `payout_${status}`,
    entityType: 'payout',
    entityId: payoutId,
    details: { reason }
  });
  return payout.rows[0];
}

module.exports = {
  toCents,
  fromCents,
  getSetting,
  getCommissionRate,
  computeSplit,
  logActivity,
  markPaymentCompleted,
  markPaymentFailed,
  releaseEarningForClass,
  reverseEarningForClass,
  getAvailableBalances,
  createPayoutForTeacher,
  markPayoutPaid,
  markPayoutFailed
};
