// Pure-logic tests for timezones, availability windows, WhatsApp numbers and email rendering.
const time = require('../services/time');
const { insideWindows } = require('../services/availability');
const { normaliseNumber } = require('../services/whatsapp');
const { renderEmail } = require('../services/notifications');

describe('time (Africa/Johannesburg)', () => {
  test('16:00 SA time is 14:00 UTC', () => {
    expect(time.zonedToUtc('2026-10-19', 16 * 60).toISOString()).toBe('2026-10-19T14:00:00.000Z');
  });
  test('midnight SA is 22:00 UTC the day before', () => {
    expect(time.zonedToUtc('2026-10-19', 0).toISOString()).toBe('2026-10-18T22:00:00.000Z');
  });
  test('local date/minute round-trip', () => {
    const d = new Date('2026-10-18T23:30:00Z'); // 01:30 on the 19th in SA
    expect(time.localDate(d)).toBe('2026-10-19');
    expect(time.localMinute(d)).toBe(90);
  });
  test('weekday, addDays, HH:MM', () => {
    expect(time.weekdayOf('2026-10-19')).toBe(1); // Monday
    expect(time.addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(time.fromHHMM('18:30')).toBe(1110);
    expect(time.fromHHMM('24:00')).toBe(1440);
    expect(time.fromHHMM('7:00')).toBeNull();
    expect(time.toHHMM(1110)).toBe('18:30');
  });
  test('isValidDate rejects impossible dates', () => {
    expect(time.isValidDate('2026-02-30')).toBe(false);
    expect(time.isValidDate('2026-02-28')).toBe(true);
    expect(time.isValidDate('tomorrow')).toBe(false);
  });
  test('works for zones with DST', () => {
    // London is UTC+1 in summer
    expect(time.zonedToUtc('2026-07-01', 9 * 60, 'Europe/London').toISOString()).toBe('2026-07-01T08:00:00.000Z');
  });
});

describe('availability windows', () => {
  const windows = [{ weekday: 1, startMinute: 15 * 60, endMinute: 19 * 60 }];
  const at = (iso, mins) => [new Date(iso), new Date(new Date(iso).getTime() + mins * 60e3)];
  test('inside the window', () => {
    expect(insideWindows(...at('2026-10-19T13:00:00Z', 60), windows, time.DEFAULT_TZ)).toBe(true); // 15:00 SA
    expect(insideWindows(...at('2026-10-19T16:00:00Z', 60), windows, time.DEFAULT_TZ)).toBe(true); // 18:00-19:00
  });
  test('running past the end or on the wrong day', () => {
    expect(insideWindows(...at('2026-10-19T16:30:00Z', 60), windows, time.DEFAULT_TZ)).toBe(false);
    expect(insideWindows(...at('2026-10-20T13:00:00Z', 60), windows, time.DEFAULT_TZ)).toBe(false);
    expect(insideWindows(...at('2026-10-19T12:00:00Z', 60), windows, time.DEFAULT_TZ)).toBe(false); // 14:00
  });
});

describe('WhatsApp numbers', () => {
  test.each([
    ['+27 82 123 4567', '+27821234567'],
    ['+61 412 345 678', '+61412345678'],
    ['0020 100 123 4567', '+201001234567'],
    ['082 123 4567', null], // local formats are ambiguous worldwide: country code required
    ['12345', null]
  ])('%s -> %s', (input, expected) => expect(normaliseNumber(input)).toBe(expected));
});

describe('email rendering', () => {
  test('escapes user content and makes links absolute', () => {
    const { html, text } = renderEmail({ title: 'Hi <b>', body: '<script>x</script>', link: '/parent/classes', data: {} });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('/parent/classes');
    expect(text).toContain('http');
  });
});
