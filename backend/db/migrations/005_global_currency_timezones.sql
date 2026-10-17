-- TaalimX is global: teachers price lessons in their own currency, and every person
-- sees times in their own timezone. Existing rows keep ZAR / Africa/Johannesburg.

-- Each person's IANA timezone (e.g. 'Australia/Sydney'), reported by their device
ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone VARCHAR(64);
UPDATE users u SET timezone = t.timezone
  FROM teachers t WHERE t.user_id = u.id AND u.timezone IS NULL AND t.timezone IS NOT NULL;
UPDATE users SET timezone = 'Africa/Johannesburg' WHERE timezone IS NULL;

-- Teacher's pricing currency (ISO 4217). Changing it only affects new bookings.
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS currency CHAR(3);
UPDATE teachers SET currency = 'ZAR' WHERE currency IS NULL;
ALTER TABLE teachers ALTER COLUMN currency SET DEFAULT 'USD';
ALTER TABLE teachers ALTER COLUMN currency SET NOT NULL;

-- Bank details for teachers outside South Africa (account number may hold an IBAN)
ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS bank_country CHAR(2),
  ADD COLUMN IF NOT EXISTS bank_swift VARCHAR(11);
UPDATE teachers SET bank_country = 'ZA' WHERE bank_country IS NULL AND bank_account_number IS NOT NULL;

-- The currency a class was booked in (the teacher's currency at booking time)
ALTER TABLE classes ADD COLUMN IF NOT EXISTS currency CHAR(3);
UPDATE classes c SET currency = COALESCE(
  (SELECT p.currency FROM payments p WHERE p.class_id = c.id ORDER BY p.id DESC LIMIT 1), 'ZAR')
  WHERE c.currency IS NULL;
ALTER TABLE classes ALTER COLUMN currency SET DEFAULT 'ZAR';
ALTER TABLE classes ALTER COLUMN currency SET NOT NULL;

UPDATE payments SET currency = 'ZAR' WHERE currency IS NULL;
ALTER TABLE payments ALTER COLUMN currency SET NOT NULL;

-- Earnings and payouts are kept per currency; a payout never mixes currencies
ALTER TABLE teacher_earnings ADD COLUMN IF NOT EXISTS currency CHAR(3);
UPDATE teacher_earnings e SET currency = p.currency FROM payments p WHERE p.id = e.payment_id AND e.currency IS NULL;
UPDATE teacher_earnings SET currency = 'ZAR' WHERE currency IS NULL;
ALTER TABLE teacher_earnings ALTER COLUMN currency SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_teacher_earnings_teacher_currency ON teacher_earnings(teacher_id, currency, status);

UPDATE payouts SET currency = 'ZAR' WHERE currency IS NULL;
ALTER TABLE payouts ALTER COLUMN currency SET NOT NULL;

-- Weekly series remember the price currency too (for display)
ALTER TABLE class_series ADD COLUMN IF NOT EXISTS currency CHAR(3);

INSERT INTO platform_settings (key, value) VALUES
  ('default_currency', '"USD"')
ON CONFLICT (key) DO NOTHING;
