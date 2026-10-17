-- Card on file (Uber-style: save card -> hold before class -> charge when the class is done)
-- and LiveKit online classrooms with attendance tracking.

ALTER TABLE parents ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255);

-- Saved payment methods. We only store provider tokens and display details, never card numbers.
CREATE TABLE IF NOT EXISTS payment_methods (
  id SERIAL PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  provider VARCHAR(20) NOT NULL CHECK (provider IN ('stripe', 'payfast')),
  provider_token VARCHAR(255),            -- Stripe pm_..., PayFast tokenization token
  brand VARCHAR(50),
  last4 VARCHAR(4),
  exp_month INTEGER,
  exp_year INTEGER,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'removed', 'failed')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payment_methods_parent ON payment_methods(parent_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_methods_one_default
  ON payment_methods(parent_id) WHERE is_default AND status = 'active';

-- How a class is paid and delivered
ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS billing_mode VARCHAR(20) NOT NULL DEFAULT 'prepaid',
  ADD COLUMN IF NOT EXISTS delivery_mode VARCHAR(20) NOT NULL DEFAULT 'online';
ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_billing_mode_check;
ALTER TABLE classes ADD CONSTRAINT classes_billing_mode_check CHECK (billing_mode IN ('prepaid', 'pay_after'));
ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_delivery_mode_check;
ALTER TABLE classes ADD CONSTRAINT classes_delivery_mode_check CHECK (delivery_mode IN ('online', 'in_person'));

-- Payments gain an 'authorized' state (card hold placed, not yet captured) and retry bookkeeping
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_status_check;
ALTER TABLE payments ADD CONSTRAINT payments_status_check
  CHECK (status IN ('pending', 'authorized', 'completed', 'failed', 'cancelled', 'refunded'));
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_method_id INTEGER REFERENCES payment_methods(id),
  ADD COLUMN IF NOT EXISTS authorized_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS charge_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_charge_error TEXT,
  ADD COLUMN IF NOT EXISTS next_charge_attempt_at TIMESTAMP;
CREATE INDEX IF NOT EXISTS idx_payments_retry ON payments(next_charge_attempt_at) WHERE status = 'failed';

-- Who was actually in the LiveKit room, and for how long
CREATE TABLE IF NOT EXISTS class_attendance (
  id SERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  role VARCHAR(20) NOT NULL CHECK (role IN ('teacher', 'parent', 'admin')),
  participant_sid VARCHAR(255),
  joined_at TIMESTAMP NOT NULL,
  left_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_class_attendance_class ON class_attendance(class_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_class_attendance_sid ON class_attendance(participant_sid) WHERE participant_sid IS NOT NULL;

INSERT INTO platform_settings (key, value) VALUES
  ('require_attendance_for_completion', 'true'),
  ('min_attendance_minutes', '10'),
  ('hold_hours_before_class', '24'),
  ('max_charge_attempts', '4')
ON CONFLICT (key) DO NOTHING;

DROP TRIGGER IF EXISTS update_payment_methods_updated_at ON payment_methods;
CREATE TRIGGER update_payment_methods_updated_at BEFORE UPDATE ON payment_methods
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
