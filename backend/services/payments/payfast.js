// PayFast (South Africa) — redirect checkout + ITN (Instant Transaction Notification).
// Docs: https://developers.payfast.co.za/docs#step_1_form_fields
const crypto = require('crypto');

const isSandbox = () => process.env.PAYFAST_SANDBOX !== 'false';
const host = () => (isSandbox() ? 'sandbox.payfast.co.za' : 'www.payfast.co.za');

// PayFast signs with PHP's urlencode(): spaces as '+', uppercase hex, and !'()* encoded.
const phpUrlencode = (value) =>
  encodeURIComponent(String(value).trim())
    .replace(/%20/g, '+')
    .replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

// Checkout fields MUST be signed in PayFast's documented order, skipping empty values.
const FIELD_ORDER = [
  'merchant_id', 'merchant_key', 'return_url', 'cancel_url', 'notify_url',
  'name_first', 'name_last', 'email_address', 'cell_number',
  'm_payment_id', 'amount', 'item_name', 'item_description',
  'custom_int1', 'custom_int2', 'custom_int3', 'custom_int4', 'custom_int5',
  'custom_str1', 'custom_str2', 'custom_str3', 'custom_str4', 'custom_str5',
  'email_confirmation', 'confirmation_address', 'payment_method'
];

function signature(pairs, passphrase) {
  let str = pairs.map(([k, v]) => `${k}=${phpUrlencode(v)}`).join('&');
  if (passphrase) str += `&passphrase=${phpUrlencode(passphrase)}`;
  return crypto.createHash('md5').update(str).digest('hex');
}

function isConfigured() {
  return Boolean(process.env.PAYFAST_MERCHANT_ID && process.env.PAYFAST_MERCHANT_KEY);
}

// Returns a self-posting form description; the browser submits it to PayFast.
function createCheckout({ payment, classData, parent }) {
  if (!isConfigured()) throw new Error('PayFast is not configured');
  const frontend = process.env.FRONTEND_URL;
  const api = process.env.API_PUBLIC_URL;

  if (payment.currency !== 'ZAR') throw new Error('PayFast only accepts payments in ZAR');
  const data = {
    merchant_id: process.env.PAYFAST_MERCHANT_ID,
    merchant_key: process.env.PAYFAST_MERCHANT_KEY,
    return_url: `${frontend}/parent/payment-success?class_id=${classData.id}&provider=payfast`,
    cancel_url: `${frontend}/parent/payment-cancelled?class_id=${classData.id}`,
    notify_url: `${api}/api/webhooks/payfast`,
    name_first: parent.first_name,
    name_last: parent.last_name,
    email_address: parent.email,
    m_payment_id: String(payment.id),
    amount: Number(payment.amount).toFixed(2),
    item_name: `TaalimX lesson: ${classData.subject}`.slice(0, 100),
    item_description: `Class #${classData.id} with ${classData.teacher_first_name} ${classData.teacher_last_name}`.slice(0, 255),
    custom_int1: String(classData.id)
  };

  const pairs = FIELD_ORDER.filter(k => data[k] !== undefined && data[k] !== '').map(k => [k, data[k]]);
  const fields = Object.fromEntries(pairs);
  fields.signature = signature(pairs, process.env.PAYFAST_PASSPHRASE);

  return { type: 'form', action: `https://${host()}/eng/process`, fields };
}

// ITN signatures cover every posted field in the order received, excluding `signature`.
function verifyItnSignature(body) {
  const pairs = Object.entries(body).filter(([k]) => k !== 'signature');
  const expected = signature(pairs, process.env.PAYFAST_PASSPHRASE);
  const received = String(body.signature || '');
  return received.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(received), Buffer.from(expected));
}

// Server-to-server confirmation that PayFast really sent this ITN.
async function confirmWithPayFast(body) {
  const paramString = Object.entries(body)
    .filter(([k]) => k !== 'signature')
    .map(([k, v]) => `${k}=${phpUrlencode(v)}`)
    .join('&');
  const response = await fetch(`https://${host()}/eng/query/validate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: paramString
  });
  return (await response.text()).trim() === 'VALID';
}

// Returns a normalized event; throws when the ITN can't be trusted.
async function parseNotification(body) {
  if (!verifyItnSignature(body)) throw new Error('Invalid PayFast signature');
  if (process.env.PAYFAST_SKIP_VALIDATE !== 'true' && !(await confirmWithPayFast(body))) {
    throw new Error('PayFast validation call rejected the ITN');
  }
  const statusMap = { COMPLETE: 'completed', FAILED: 'failed', CANCELLED: 'cancelled' };
  if (String(body.m_payment_id || '').startsWith('pm_')) {
    return {
      kind: 'payment_method',
      paymentMethodId: parseInt(body.m_payment_id.slice(3), 10),
      status: statusMap[body.payment_status] || 'pending',
      token: body.token,
      eventId: `payfast_pm_${body.m_payment_id}_${body.payment_status}`
    };
  }
  return {
    kind: 'payment',
    paymentId: parseInt(body.m_payment_id, 10),
    status: statusMap[body.payment_status] || 'pending',
    amountPaid: body.amount_gross,
    providerReference: body.pf_payment_id,
    eventId: `payfast_${body.pf_payment_id}_${body.payment_status}`
  };
}

// ---------- Card on file (PayFast tokenization + adhoc charges) ----------
// https://developers.payfast.co.za/docs#tokenization  and  #adhoc_payments

// Saves a card: subscription_type=2 with a zero amount (no initial charge).
// The ITN carries `token`, which we store on the payment_methods row.
function createTokenizationCheckout({ paymentMethodRowId, parent, returnPath = '/parent/payment-methods' }) {
  if (!isConfigured()) throw new Error('PayFast is not configured');
  const frontend = process.env.FRONTEND_URL;
  const data = {
    merchant_id: process.env.PAYFAST_MERCHANT_ID,
    merchant_key: process.env.PAYFAST_MERCHANT_KEY,
    return_url: `${frontend}${returnPath}?saved=payfast`,
    cancel_url: `${frontend}${returnPath}?cancelled=1`,
    notify_url: `${process.env.API_PUBLIC_URL}/api/webhooks/payfast`,
    name_first: parent.first_name,
    name_last: parent.last_name,
    email_address: parent.email,
    m_payment_id: `pm_${paymentMethodRowId}`,
    amount: '0.00',
    item_name: 'TaalimX saved card',
    subscription_type: '2'
  };
  // subscription fields are signed after the standard field order
  const order = [...FIELD_ORDER, 'subscription_type'];
  const pairs = order.filter(k => data[k] !== undefined && data[k] !== '').map(k => [k, data[k]]);
  const fields = Object.fromEntries(pairs);
  fields.signature = signature(pairs, process.env.PAYFAST_PASSPHRASE);
  return { type: 'form', action: `https://${host()}/eng/process`, fields };
}

// API signature: all headers + body params sorted alphabetically, passphrase included.
function apiSignature(params) {
  const all = { ...params };
  if (process.env.PAYFAST_PASSPHRASE) all.passphrase = process.env.PAYFAST_PASSPHRASE;
  const str = Object.keys(all).sort().map(k => `${k}=${phpUrlencode(all[k])}`).join('&');
  return crypto.createHash('md5').update(str).digest('hex');
}

// Charges a tokenized card. Amount in rands; PayFast's API takes cents.
async function chargeToken({ token, amount, itemName, paymentId }) {
  const headers = {
    'merchant-id': process.env.PAYFAST_MERCHANT_ID,
    version: 'v1',
    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00')
  };
  const body = {
    amount: Math.round(Number(amount) * 100),
    item_name: itemName.slice(0, 100),
    m_payment_id: String(paymentId)
  };
  headers.signature = apiSignature({ ...headers, ...body });
  const url = `https://api.payfast.co.za/subscriptions/${encodeURIComponent(token)}/adhoc${isSandbox() ? '?testing=true' : ''}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.status !== 'success' || result.data?.response === false) {
    throw new Error(result.data?.message || result.message || `PayFast adhoc charge failed (${response.status})`);
  }
  return { reference: result.data?.pf_payment_id ? String(result.data.pf_payment_id) : `adhoc_${paymentId}` };
}

module.exports = {
  isConfigured, createCheckout, parseNotification, verifyItnSignature, signature, phpUrlencode, FIELD_ORDER,
  createTokenizationCheckout, chargeToken, apiSignature
};
