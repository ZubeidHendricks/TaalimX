// Parent saved cards (card on file) and settling failed after-class charges.
const express = require('express');
const Joi = require('joi');
const { query, transaction } = require('../db');
const { auth, authorize } = require('../middleware/auth');
const stripe = require('../services/payments/stripe');
const payfast = require('../services/payments/payfast');
const billing = require('../services/billing');

const router = express.Router();
router.use(auth, authorize('parent'));

async function getParent(userId) {
  const result = await query(
    `SELECT p.*, COALESCE(p.email, u.email) AS email FROM parents p JOIN users u ON u.id = p.user_id WHERE p.user_id = $1`,
    [userId]
  );
  return result.rows[0];
}

const publicMethod = (m) => ({
  id: m.id, provider: m.provider, brand: m.brand, last4: m.last4,
  expMonth: m.exp_month, expYear: m.exp_year, isDefault: m.is_default, status: m.status
});

// Which providers can save a card right now
router.get('/providers', (req, res) => {
  const list = [];
  if (payfast.isConfigured()) list.push({ id: 'payfast', label: 'Save a card with PayFast' });
  if (stripe.isConfigured()) list.push({ id: 'stripe', label: 'Save a card with Stripe' });
  res.json(list);
});

router.get('/', async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    if (!parent) return res.status(404).json({ error: 'Parent profile not found' });
    const result = await query(
      `SELECT * FROM payment_methods WHERE parent_id = $1 AND status = 'active' ORDER BY is_default DESC, created_at DESC`,
      [parent.id]
    );
    res.json(result.rows.map(publicMethod));
  } catch (error) {
    console.error('Error listing payment methods:', error);
    res.status(500).json({ error: 'Failed to load saved cards' });
  }
});

const addSchema = Joi.object({
  provider: Joi.string().valid('payfast', 'stripe').required(),
  // where the provider sends the parent back to (onboarding vs settings)
  returnPath: Joi.string().valid('/parent/payment-methods', '/parent/onboarding').default('/parent/payment-methods')
});

// Starts the provider's hosted "save card" flow. Same checkout descriptor shape as /api/checkout.
router.post('/', async (req, res) => {
  try {
    const { error, value } = addSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const provider = value.provider === 'stripe' ? stripe : payfast;
    if (!provider.isConfigured()) return res.status(400).json({ error: 'That provider is not available' });

    const parent = await getParent(req.user.id);
    if (!parent) return res.status(404).json({ error: 'Parent profile not found' });

    const row = (await query(
      `INSERT INTO payment_methods (parent_id, provider, status) VALUES ($1, $2, 'pending') RETURNING id`,
      [parent.id, value.provider]
    )).rows[0];

    let checkout;
    if (value.provider === 'stripe') {
      const customerId = await stripe.ensureCustomer(parent);
      if (customerId !== parent.stripe_customer_id) {
        await query('UPDATE parents SET stripe_customer_id = $1 WHERE id = $2', [customerId, parent.id]);
      }
      checkout = await stripe.createSetupSession({ customerId, paymentMethodRowId: row.id, returnPath: value.returnPath });
    } else {
      checkout = payfast.createTokenizationCheckout({ paymentMethodRowId: row.id, parent, returnPath: value.returnPath });
    }
    res.status(201).json({ paymentMethodId: row.id, checkout });
  } catch (error) {
    console.error('Error starting card setup:', error);
    res.status(500).json({ error: 'Could not start saving a card' });
  }
});

router.post('/:id/default', async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    const updated = await transaction(async (client) => {
      const owned = await client.query(
        `SELECT id FROM payment_methods WHERE id = $1 AND parent_id = $2 AND status = 'active'`,
        [req.params.id, parent?.id]
      );
      if (!owned.rows.length) return null;
      await client.query('UPDATE payment_methods SET is_default = FALSE WHERE parent_id = $1', [parent.id]);
      return (await client.query('UPDATE payment_methods SET is_default = TRUE WHERE id = $1 RETURNING *', [req.params.id])).rows[0];
    });
    if (!updated) return res.status(404).json({ error: 'Card not found' });
    res.json(publicMethod(updated));
  } catch (error) {
    console.error('Error setting default card:', error);
    res.status(500).json({ error: 'Failed to update card' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    const removed = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE payment_methods SET status = 'removed', is_default = FALSE
         WHERE id = $1 AND parent_id = $2 AND status = 'active' RETURNING *`,
        [req.params.id, parent?.id]
      );
      if (!result.rows.length) return null;
      // Promote the newest remaining card to default
      await client.query(
        `UPDATE payment_methods SET is_default = TRUE WHERE id = (
           SELECT id FROM payment_methods WHERE parent_id = $1 AND status = 'active' ORDER BY created_at DESC LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM payment_methods WHERE parent_id = $1 AND status = 'active' AND is_default)`,
        [parent.id]
      );
      return result.rows[0];
    });
    if (!removed) return res.status(404).json({ error: 'Card not found' });
    res.json({ removed: true });
  } catch (error) {
    console.error('Error removing card:', error);
    res.status(500).json({ error: 'Failed to remove card' });
  }
});

// Failed after-class charges. While any exist, the parent can't book new classes.
router.get('/outstanding', async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    if (!parent) return res.status(404).json({ error: 'Parent profile not found' });
    const items = await billing.getOutstanding(parent.id);
    // Totals per currency; `total`/`currency` describe the first one (most parents owe in one currency)
    const totals = {};
    for (const i of items) totals[i.currency] = (totals[i.currency] || 0) + Number(i.amount);
    const byCurrency = Object.entries(totals).map(([currency, amount]) => ({ currency, total: amount.toFixed(2) }));
    res.json({ items, total: byCurrency[0]?.total || '0.00', currency: byCurrency[0]?.currency || null, totals: byCurrency });
  } catch (error) {
    console.error('Error loading outstanding charges:', error);
    res.status(500).json({ error: 'Failed to load outstanding charges' });
  }
});

router.post('/outstanding/:paymentId/retry', async (req, res) => {
  try {
    const parent = await getParent(req.user.id);
    const owned = await query(
      `SELECT id FROM payments WHERE id = $1 AND parent_id = $2 AND status = 'failed'`,
      [req.params.paymentId, parent?.id]
    );
    if (!owned.rows.length) return res.status(404).json({ error: 'Nothing to settle' });
    const result = await billing.retryWithDefaultCard(owned.rows[0].id, parent.id);
    if (result.status !== 'completed') {
      return res.status(402).json({ error: result.error || 'The charge did not go through', ...result });
    }
    res.json(result);
  } catch (error) {
    console.error('Error retrying charge:', error);
    res.status(400).json({ error: error.message || 'Failed to retry charge' });
  }
});

module.exports = router;
