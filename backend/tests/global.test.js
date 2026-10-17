// Global: per-teacher currency and per-person timezones
const money = require('../services/money');
const time = require('../services/time');

describe('currencies', () => {
  test('PayFast is rand-only; Stripe charges every listed currency', () => {
    expect(money.canCharge('payfast', 'ZAR')).toBe(true);
    expect(money.canCharge('payfast', 'USD')).toBe(false);
    for (const code of money.CODES) expect(money.canCharge('stripe', code)).toBe(true);
  });
  test('PayPal does not offer rand', () => {
    expect(money.canCharge('paypal', 'ZAR')).toBe(false);
    expect(money.canCharge('paypal', 'GBP')).toBe(true);
  });
  test('minor units and formatting', () => {
    expect(money.toMinor('25.10')).toBe(2510);
    expect(money.format(25, 'USD')).toBe('$25.00');
    expect(money.isSupported('egp')).toBe(true);
    expect(money.isSupported('XYZ')).toBe(false);
  });
});

describe('timezones', () => {
  test('validates IANA names', () => {
    expect(time.isValidTimezone('Australia/Sydney')).toBe(true);
    expect(time.isValidTimezone('Africa/Cairo')).toBe(true);
    expect(time.isValidTimezone('Nowhere/Land')).toBe(false);
    expect(time.isValidTimezone('')).toBe(false);
  });
  test('Cairo wall clock to UTC across DST (summer UTC+3, winter UTC+2)', () => {
    expect(time.zonedToUtc('2026-07-01', 18 * 60, 'Africa/Cairo').toISOString()).toBe('2026-07-01T15:00:00.000Z');
    expect(time.zonedToUtc('2026-12-01', 18 * 60, 'Africa/Cairo').toISOString()).toBe('2026-12-01T16:00:00.000Z');
  });
  test('the same lesson is a different local day/time in Sydney', () => {
    const lesson = time.zonedToUtc('2026-12-01', 18 * 60, 'Africa/Cairo'); // Tue 18:00 Cairo
    expect(time.localDate(lesson, 'Australia/Sydney')).toBe('2026-12-02'); // Wed in Sydney
    expect(time.toHHMM(time.localMinute(lesson, 'Australia/Sydney'))).toBe('03:00'); // UTC+11 in summer
  });
});
