const crypto = require('crypto');
const payfast = require('../services/payments/payfast');
const ledger = require('../services/ledger');

describe('ledger.computeSplit', () => {
  it('takes the commission and gives the rest to the teacher', () => {
    expect(ledger.computeSplit(150, 0.1)).toEqual({ grossAmount: '150.00', platformFee: '15.00', teacherAmount: '135.00' });
  });

  it('rounds in cents without losing money', () => {
    const split = ledger.computeSplit('199.99', 0.15);
    expect(split.platformFee).toBe('30.00');
    expect(split.teacherAmount).toBe('169.99');
    expect(ledger.toCents(split.platformFee) + ledger.toCents(split.teacherAmount)).toBe(19999);
  });

  it('handles 0% commission', () => {
    expect(ledger.computeSplit(100, 0).teacherAmount).toBe('100.00');
  });
});

describe('PayFast signing', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.PAYFAST_MERCHANT_ID = '10000100';
    process.env.PAYFAST_MERCHANT_KEY = '46f0cd694581a';
    process.env.PAYFAST_PASSPHRASE = 'jt7NOE43FZPn';
    process.env.FRONTEND_URL = 'http://localhost:3001';
    process.env.API_PUBLIC_URL = 'https://api.example.com';
  });
  afterAll(() => { process.env = env; });

  it('urlencodes like PHP (spaces as +, uppercase hex, encodes !\'()*)', () => {
    expect(payfast.phpUrlencode("Quran (Tajweed) & Arabic!")).toBe('Quran+%28Tajweed%29+%26+Arabic%21');
    expect(payfast.phpUrlencode('  trimmed  ')).toBe('trimmed');
  });

  it('signs fields in documented order with the passphrase appended', () => {
    const pairs = [['merchant_id', '10000100'], ['amount', '100.00'], ['item_name', 'Test Item']];
    const expected = crypto.createHash('md5')
      .update('merchant_id=10000100&amount=100.00&item_name=Test+Item&passphrase=jt7NOE43FZPn')
      .digest('hex');
    expect(payfast.signature(pairs, 'jt7NOE43FZPn')).toBe(expected);
  });

  const checkout = () => payfast.createCheckout({
    payment: { id: 42, amount: '180.00', currency: 'ZAR' },
    classData: { id: 7, subject: 'Tajweed', teacher_first_name: 'Yusuf', teacher_last_name: 'Abrahams' },
    parent: { first_name: 'Nadia', last_name: 'Salie', email: 'nadia@example.com' }
  });

  it('builds a signed form posting to the sandbox with our payment id', () => {
    const form = checkout();
    expect(form.type).toBe('form');
    expect(form.action).toBe('https://sandbox.payfast.co.za/eng/process');
    expect(form.fields.m_payment_id).toBe('42');
    expect(form.fields.amount).toBe('180.00');
    expect(form.fields.notify_url).toBe('https://api.example.com/api/webhooks/payfast');
    // field order must follow PayFast's documented order
    const keys = Object.keys(form.fields).filter(k => k !== 'signature');
    const ordered = payfast.FIELD_ORDER.filter(k => keys.includes(k));
    expect(keys).toEqual(ordered);
  });

  it('accepts an ITN signed with the passphrase and rejects tampering', () => {
    const itn = {
      m_payment_id: '42', pf_payment_id: '1089250', payment_status: 'COMPLETE',
      item_name: 'TaalimX lesson: Tajweed', amount_gross: '180.00', amount_fee: '-4.14',
      amount_net: '175.86', merchant_id: '10000100'
    };
    itn.signature = payfast.signature(Object.entries(itn), process.env.PAYFAST_PASSPHRASE);
    expect(payfast.verifyItnSignature(itn)).toBe(true);
    expect(payfast.verifyItnSignature({ ...itn, amount_gross: '1.00' })).toBe(false);
    expect(payfast.verifyItnSignature({ ...itn, signature: 'nope' })).toBe(false);
  });

  it('parses a trusted ITN into a payment outcome', async () => {
    process.env.PAYFAST_SKIP_VALIDATE = 'true';
    const itn = { m_payment_id: '42', pf_payment_id: '1089250', payment_status: 'COMPLETE', amount_gross: '180.00' };
    itn.signature = payfast.signature(Object.entries(itn), process.env.PAYFAST_PASSPHRASE);
    await expect(payfast.parseNotification(itn)).resolves.toMatchObject({
      paymentId: 42, status: 'completed', amountPaid: '180.00', providerReference: '1089250'
    });
    delete process.env.PAYFAST_SKIP_VALIDATE;
  });

  it('builds a zero-amount tokenization form for saving a card', () => {
    const form = payfast.createTokenizationCheckout({
      paymentMethodRowId: 9, parent: { first_name: 'Nadia', last_name: 'Salie', email: 'nadia@example.com' }
    });
    expect(form.fields).toMatchObject({ m_payment_id: 'pm_9', amount: '0.00', subscription_type: '2' });
    const pairs = Object.entries(form.fields).filter(([k]) => k !== 'signature');
    expect(form.fields.signature).toBe(payfast.signature(pairs, process.env.PAYFAST_PASSPHRASE));
  });

  it('recognises a saved-card ITN and returns the token', async () => {
    process.env.PAYFAST_SKIP_VALIDATE = 'true';
    const itn = { m_payment_id: 'pm_9', pf_payment_id: '77', payment_status: 'COMPLETE', token: 'dc0521d3-55fe-269b-fa00-b647310d760f' };
    itn.signature = payfast.signature(Object.entries(itn), process.env.PAYFAST_PASSPHRASE);
    await expect(payfast.parseNotification(itn)).resolves.toMatchObject({
      kind: 'payment_method', paymentMethodId: 9, status: 'completed', token: itn.token
    });
    delete process.env.PAYFAST_SKIP_VALIDATE;
  });

  it('signs API calls over alphabetically sorted headers and body with the passphrase', () => {
    const params = { version: 'v1', 'merchant-id': '10000100', timestamp: '2026-10-16T10:00:00+00:00', amount: 18000, item_name: 'Lesson' };
    const str = 'amount=18000&item_name=Lesson&merchant-id=10000100&passphrase=jt7NOE43FZPn&timestamp=2026-10-16T10%3A00%3A00%2B00%3A00&version=v1';
    expect(payfast.apiSignature(params)).toBe(crypto.createHash('md5').update(str).digest('hex'));
  });
});
