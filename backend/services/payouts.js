// Payout execution. EFT payouts are paid by an admin outside the system and then
// marked paid; Stripe payouts are sent as Connect transfers.
const { query, transaction } = require('../db');
const ledger = require('./ledger');
const stripeProvider = require('./payments/stripe');

async function sendStripePayout(payoutId, processedBy) {
  const result = await query(
    `SELECT po.*, t.stripe_account_id,
            (SELECT p.provider_transaction_id FROM teacher_earnings e JOIN payments p ON p.id = e.payment_id
             WHERE e.payout_id = po.id AND p.payment_method = 'stripe' LIMIT 1) AS payment_intent_id,
            (SELECT COUNT(*) FROM teacher_earnings e WHERE e.payout_id = po.id)::int AS earnings_count
     FROM payouts po JOIN teachers t ON t.id = po.teacher_id
     WHERE po.id = $1`,
    [payoutId]
  );
  const payout = result.rows[0];
  if (!payout || payout.method !== 'stripe' || payout.status !== 'pending') return null;
  if (!payout.stripe_account_id) throw new Error('Teacher has no connected Stripe account');

  await query(`UPDATE payouts SET status = 'processing' WHERE id = $1`, [payoutId]);
  try {
    const transfer = await stripeProvider.transferToTeacher({
      amount: payout.amount,
      currency: payout.currency,
      destination: payout.stripe_account_id,
      // Only pin to the source charge when the payout covers exactly that one charge
      paymentIntentId: payout.earnings_count === 1 ? payout.payment_intent_id : null,
      payoutId
    });
    const paid = await transaction(client => ledger.markPayoutPaid(client, payoutId, {
      reference: transfer.id,
      stripeTransferId: transfer.id,
      processedBy
    }));
    if (paid) require('./notifications').payoutPaid(payoutId);
    return paid;
  } catch (error) {
    await transaction(client => ledger.markPayoutFailed(client, payoutId, { reason: error.message, processedBy }));
    throw error;
  }
}

// After a class is completed: if it was paid by card and the teacher is connected to
// Stripe, pay that single earning out immediately. Otherwise it waits for the admin run.
async function tryInstantStripePayout(classId) {
  if (!stripeProvider.isConfigured()) return null;
  const result = await query(
    `SELECT e.id, e.teacher_id, t.stripe_account_id, t.stripe_payouts_enabled, p.payment_method
     FROM teacher_earnings e
     JOIN teachers t ON t.id = e.teacher_id
     JOIN payments p ON p.id = e.payment_id
     WHERE e.class_id = $1 AND e.status = 'available' AND e.payout_id IS NULL`,
    [classId]
  );
  const earning = result.rows[0];
  if (!earning || earning.payment_method !== 'stripe' || !earning.stripe_payouts_enabled) return null;

  const payout = await transaction(async (client) => {
    const created = await client.query(
      `INSERT INTO payouts (teacher_id, amount, method, status)
       SELECT teacher_id, net_amount, 'stripe', 'pending' FROM teacher_earnings WHERE id = $1
       RETURNING *`,
      [earning.id]
    );
    await client.query('UPDATE teacher_earnings SET payout_id = $1 WHERE id = $2', [created.rows[0].id, earning.id]);
    return created.rows[0];
  });

  try {
    return await sendStripePayout(payout.id, null);
  } catch (error) {
    // The earning is back in the available balance; the admin payout run will pick it up.
    console.error(`Instant Stripe payout failed for class ${classId}:`, error.message);
    return null;
  }
}

module.exports = { sendStripePayout, tryInstantStripePayout };
