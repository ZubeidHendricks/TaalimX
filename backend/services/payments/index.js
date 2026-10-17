const payfast = require('./payfast');
const stripe = require('./stripe');
const paypal = require('./paypal');
const { getSetting } = require('../ledger');
const money = require('../money');

const providers = { payfast, stripe, paypal };

const PROVIDER_LABELS = {
  payfast: 'PayFast (card, Instant EFT, SnapScan)',
  stripe: 'Card (Stripe)',
  paypal: 'PayPal'
};

// Providers that an admin has enabled, that have credentials configured and,
// when a currency is given, that can charge it (e.g. PayFast is rand-only).
async function availableProviders(currency) {
  const enabled = await getSetting('enabled_payment_providers', Object.keys(providers));
  return enabled
    .filter(name => providers[name] && providers[name].isConfigured())
    .filter(name => !currency || money.canCharge(name, currency))
    .map(name => ({ id: name, label: PROVIDER_LABELS[name] }));
}

function getProvider(name) {
  const provider = providers[name];
  if (!provider) throw new Error(`Unknown payment provider: ${name}`);
  return provider;
}

module.exports = { providers, availableProviders, getProvider };
