// Stripe — hosted Checkout for card payments, Connect transfers for teacher payouts.
const Stripe = require('stripe');
const money = require('../money');

let client;
const stripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('Stripe is not configured');
  client = client || new Stripe(process.env.STRIPE_SECRET_KEY);
  return client;
};

const isConfigured = () => Boolean(process.env.STRIPE_SECRET_KEY);

async function createCheckout({ payment, classData, parent }) {
  const frontend = process.env.FRONTEND_URL;
  const session = await stripe().checkout.sessions.create(
    {
      mode: 'payment',
      customer_email: parent.email,
      client_reference_id: String(payment.id),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: payment.currency.toLowerCase(),
          unit_amount: money.toMinor(payment.amount),
          product_data: {
            name: `TaalimX lesson: ${classData.subject}`,
            description: `Class #${classData.id} with ${classData.teacher_first_name} ${classData.teacher_last_name}`
          }
        }
      }],
      metadata: { payment_id: String(payment.id), class_id: String(classData.id) },
      payment_intent_data: {
        transfer_group: `class_${classData.id}`,
        metadata: { payment_id: String(payment.id), class_id: String(classData.id) }
      },
      success_url: `${frontend}/parent/payment-success?class_id=${classData.id}&provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${frontend}/parent/payment-cancelled?class_id=${classData.id}`
    },
    // One Checkout Session per payment attempt row
    { idempotencyKey: `checkout_payment_${payment.id}_${payment.updated_at ? new Date(payment.updated_at).getTime() : ''}` }
  );
  return { type: 'redirect', url: session.url, providerReference: session.id };
}

// Verifies the Stripe-Signature header against the raw request body.
function constructEvent(rawBody, signatureHeader) {
  if (!process.env.STRIPE_WEBHOOK_SECRET) throw new Error('STRIPE_WEBHOOK_SECRET is not set');
  return stripe().webhooks.constructEvent(rawBody, signatureHeader, process.env.STRIPE_WEBHOOK_SECRET);
}

// Moves a teacher's share from the platform balance to their connected account.
// `source_transaction` ties the transfer to the original charge so it can't outrun settlement.
async function transferToTeacher({ amount, currency, destination, paymentIntentId, payoutId }) {
  let sourceTransaction;
  if (paymentIntentId) {
    const intent = await stripe().paymentIntents.retrieve(paymentIntentId);
    sourceTransaction = intent.latest_charge || undefined;
  }
  return stripe().transfers.create(
    {
      amount: money.toMinor(amount),
      currency: currency.toLowerCase(),
      destination,
      source_transaction: sourceTransaction,
      metadata: { payout_id: String(payoutId) }
    },
    { idempotencyKey: `payout_${payoutId}` }
  );
}

async function createConnectOnboardingLink({ teacher }) {
  let accountId = teacher.stripe_account_id;
  if (!accountId) {
    const account = await stripe().accounts.create({
      type: 'express',
      // Express accounts live in the teacher's bank country (falls back to the platform default)
      country: teacher.bank_country || process.env.STRIPE_CONNECT_COUNTRY || 'ZA',
      email: teacher.email,
      capabilities: { transfers: { requested: true } },
      metadata: { teacher_id: String(teacher.id) }
    });
    accountId = account.id;
  }
  const link = await stripe().accountLinks.create({
    account: accountId,
    type: 'account_onboarding',
    refresh_url: `${process.env.FRONTEND_URL}/teacher/payouts?stripe=refresh`,
    return_url: `${process.env.FRONTEND_URL}/teacher/payouts?stripe=return`
  });
  return { accountId, url: link.url };
}

// ---------- Card on file ----------

async function ensureCustomer(parent) {
  if (parent.stripe_customer_id) return parent.stripe_customer_id;
  const customer = await stripe().customers.create({
    email: parent.email,
    name: `${parent.first_name} ${parent.last_name}`,
    metadata: { parent_id: String(parent.id) }
  });
  return customer.id;
}

// Hosted page where the parent saves a card without paying anything.
async function createSetupSession({ customerId, paymentMethodRowId, returnPath = '/parent/payment-methods' }) {
  const frontend = process.env.FRONTEND_URL;
  const session = await stripe().checkout.sessions.create({
    mode: 'setup',
    customer: customerId,
    payment_method_types: ['card'],
    metadata: { payment_method_row_id: String(paymentMethodRowId) },
    success_url: `${frontend}${returnPath}?saved=stripe`,
    cancel_url: `${frontend}${returnPath}?cancelled=1`
  });
  return { type: 'redirect', url: session.url };
}

// Card details for display, from a completed setup session.
async function describeSetupSession(session) {
  const intent = await stripe().setupIntents.retrieve(session.setup_intent, { expand: ['payment_method'] });
  const pm = intent.payment_method;
  return {
    token: pm.id,
    brand: pm.card?.brand,
    last4: pm.card?.last4,
    expMonth: pm.card?.exp_month,
    expYear: pm.card?.exp_year
  };
}

// Off-session charge on the saved card. `capture: false` places a hold (Uber-style)
// that is captured when the class is completed; card holds last about 7 days.
async function chargeSavedCard({ amount, currency, customerId, paymentMethodToken, paymentId, classId, capture }) {
  const intent = await stripe().paymentIntents.create(
    {
      amount: money.toMinor(amount),
      currency: currency.toLowerCase(),
      customer: customerId,
      payment_method: paymentMethodToken,
      off_session: true,
      confirm: true,
      capture_method: capture ? 'automatic' : 'manual',
      transfer_group: `class_${classId}`,
      metadata: { payment_id: String(paymentId), class_id: String(classId) }
    },
    { idempotencyKey: `card_${capture ? 'charge' : 'hold'}_${paymentId}_${Date.now() >> 16}` }
  );
  return intent; // status: 'requires_capture' (hold) | 'succeeded' | throws on decline
}

const captureHold = (paymentIntentId) =>
  stripe().paymentIntents.capture(paymentIntentId, {}, { idempotencyKey: `capture_${paymentIntentId}` });

const releaseHold = (paymentIntentId) => stripe().paymentIntents.cancel(paymentIntentId);

module.exports = {
  isConfigured, createCheckout, constructEvent, transferToTeacher, createConnectOnboardingLink, stripe,
  ensureCustomer, createSetupSession, describeSetupSession, chargeSavedCard, captureHold, releaseHold
};
