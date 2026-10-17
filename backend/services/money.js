// Currencies a teacher can price lessons in, and which payment providers can charge each one.
// All listed currencies use 2 minor units (cents), so amounts are stored as DECIMAL(10,2).
// Zero-decimal currencies (JPY, KRW…) and 3-decimal ones (KWD, BHD…) are deliberately left out
// until the ledger handles minor units per currency.
const STRIPE = 'stripe';
const PAYPAL = 'paypal';
const PAYFAST = 'payfast';

const CURRENCIES = {
  USD: { name: 'US dollar', providers: [STRIPE, PAYPAL] },
  GBP: { name: 'British pound', providers: [STRIPE, PAYPAL] },
  EUR: { name: 'Euro', providers: [STRIPE, PAYPAL] },
  ZAR: { name: 'South African rand', providers: [STRIPE, PAYFAST] },
  AUD: { name: 'Australian dollar', providers: [STRIPE, PAYPAL] },
  CAD: { name: 'Canadian dollar', providers: [STRIPE, PAYPAL] },
  NZD: { name: 'New Zealand dollar', providers: [STRIPE, PAYPAL] },
  SGD: { name: 'Singapore dollar', providers: [STRIPE, PAYPAL] },
  MYR: { name: 'Malaysian ringgit', providers: [STRIPE, PAYPAL] },
  AED: { name: 'UAE dirham', providers: [STRIPE] },
  SAR: { name: 'Saudi riyal', providers: [STRIPE] },
  QAR: { name: 'Qatari riyal', providers: [STRIPE] },
  EGP: { name: 'Egyptian pound', providers: [STRIPE] },
  TRY: { name: 'Turkish lira', providers: [STRIPE] },
  PKR: { name: 'Pakistani rupee', providers: [STRIPE] },
  INR: { name: 'Indian rupee', providers: [STRIPE] },
};

const DEFAULT_CURRENCY = 'USD';
const CODES = Object.keys(CURRENCIES);

const normalise = (code) => String(code || '').trim().toUpperCase();
const isSupported = (code) => Object.prototype.hasOwnProperty.call(CURRENCIES, normalise(code));

// Providers able to charge this currency (before checking admin settings / credentials)
const providersFor = (code) => (CURRENCIES[normalise(code)] || { providers: [] }).providers;
const canCharge = (provider, code) => providersFor(code).includes(provider);

// Amount in the provider's smallest unit (cents)
const toMinor = (amount) => Math.round(Number(amount) * 100);

// "R 150.00", "$25.00", "E£400.00" — for emails and notifications
function format(amount, code, locale = 'en') {
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: normalise(code) || DEFAULT_CURRENCY }).format(Number(amount));
  } catch {
    return `${normalise(code)} ${Number(amount).toFixed(2)}`;
  }
}

const list = () => CODES.map(code => ({ code, name: CURRENCIES[code].name, providers: CURRENCIES[code].providers }));

module.exports = { CURRENCIES, CODES, DEFAULT_CURRENCY, normalise, isSupported, providersFor, canCharge, toMinor, format, list };
