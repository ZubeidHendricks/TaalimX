// PayPal — order + capture flow (kept as a third option alongside PayFast and Stripe).
const { Client, Environment } = require('@paypal/paypal-server-sdk');

let client;
const paypal = () => {
  if (!isConfigured()) throw new Error('PayPal is not configured');
  client = client || new Client({
    environment: process.env.NODE_ENV === 'production' ? Environment.Production : Environment.Sandbox,
    clientCredentialsAuthCredentials: {
      oAuthClientId: process.env.PAYPAL_CLIENT_ID,
      oAuthClientSecret: process.env.PAYPAL_CLIENT_SECRET
    }
  });
  return client;
};

const isConfigured = () => Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET);

async function createCheckout({ payment, classData }) {
  const frontend = process.env.FRONTEND_URL;
  const { body } = await paypal().orders.ordersCreate({
    body: {
      intent: 'CAPTURE',
      purchase_units: [{
        reference_id: `class_${classData.id}`,
        amount: { currency_code: payment.currency, value: Number(payment.amount).toFixed(2) },
        description: `TaalimX lesson: ${classData.subject}`,
        custom_id: String(payment.id),
        invoice_id: `TX-${payment.id}-${Date.now()}`
      }],
      application_context: {
        brand_name: 'TaalimX',
        shipping_preference: 'NO_SHIPPING',
        user_action: 'PAY_NOW',
        return_url: `${frontend}/parent/payment-success?class_id=${classData.id}&provider=paypal`,
        cancel_url: `${frontend}/parent/payment-cancelled?class_id=${classData.id}`
      }
    },
    prefer: 'return=representation'
  });
  const order = typeof body === 'string' ? JSON.parse(body) : body;
  return {
    type: 'redirect',
    url: order.links.find(link => link.rel === 'approve').href,
    providerReference: order.id
  };
}

async function captureOrder(orderId) {
  const { body } = await paypal().orders.ordersCapture({ id: orderId, body: {} });
  const capture = typeof body === 'string' ? JSON.parse(body) : body;
  const captureUnit = capture.purchase_units?.[0]?.payments?.captures?.[0];
  return {
    status: capture.status,
    captureId: captureUnit?.id || capture.id,
    amount: captureUnit?.amount?.value
  };
}

module.exports = { isConfigured, createCheckout, captureOrder };
