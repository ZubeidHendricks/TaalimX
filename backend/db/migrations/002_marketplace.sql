-- Marketplace money flow: parent pays the platform, the teacher's share is
-- released to a ledger when the class is completed, admin pays it out.

-- Teacher pricing, profile and payout details
ALTER TABLE teachers
  ADD COLUMN IF NOT EXISTS lesson_price DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS lesson_duration_minutes INTEGER DEFAULT 60,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS subjects TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS bank_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS bank_account_holder VARCHAR(200),
  ADD COLUMN IF NOT EXISTS bank_account_number VARCHAR(50),
  ADD COLUMN IF NOT EXISTS bank_branch_code VARCHAR(20),
  ADD COLUMN IF NOT EXISTS bank_account_type VARCHAR(20),
  ADD COLUMN IF NOT EXISTS stripe_account_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS stripe_payouts_enabled BOOLEAN DEFAULT FALSE,
  -- written by routes/uploads.js but missing from the baseline schema
  ADD COLUMN IF NOT EXISTS id_document_url TEXT,
  ADD COLUMN IF NOT EXISTS police_clearance_url TEXT;

-- Classes: 'scheduled' = booked but unpaid, 'confirmed' = paid
ALTER TABLE classes DROP CONSTRAINT IF EXISTS classes_status_check;
ALTER TABLE classes ADD CONSTRAINT classes_status_check
  CHECK (status IN ('scheduled', 'confirmed', 'completed', 'cancelled'));
ALTER TABLE classes
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT;

-- Payments: provider-agnostic, with the commission split frozen at payment time
ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS currency VARCHAR(3) DEFAULT 'ZAR',
  ADD COLUMN IF NOT EXISTS provider_reference VARCHAR(255),
  ADD COLUMN IF NOT EXISTS provider_transaction_id VARCHAR(255),
  ADD COLUMN IF NOT EXISTS commission_rate DECIMAL(5, 4),
  ADD COLUMN IF NOT EXISTS platform_fee DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS teacher_amount DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMP;
ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_method_check;
ALTER TABLE payments ADD CONSTRAINT payments_payment_method_check
  CHECK (payment_method IN ('paypal', 'payfast', 'stripe'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_reference
  ON payments(payment_method, provider_reference) WHERE provider_reference IS NOT NULL;

-- Platform-wide settings editable by admins
CREATE TABLE IF NOT EXISTS platform_settings (
  key VARCHAR(100) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by INTEGER REFERENCES users(id),
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO platform_settings (key, value) VALUES
  ('commission_rate', '0.10'),
  ('default_lesson_price', '150'),
  ('enabled_payment_providers', '["payfast", "stripe", "paypal"]')
ON CONFLICT (key) DO NOTHING;

-- Payout batches (one per teacher per payout run)
CREATE TABLE IF NOT EXISTS payouts (
  id SERIAL PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(3) DEFAULT 'ZAR',
  method VARCHAR(20) NOT NULL CHECK (method IN ('eft', 'stripe')),
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'paid', 'failed', 'cancelled')),
  reference VARCHAR(255),
  stripe_transfer_id VARCHAR(255),
  failure_reason TEXT,
  created_by INTEGER REFERENCES users(id),
  processed_by INTEGER REFERENCES users(id),
  processed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payouts_teacher_id ON payouts(teacher_id);
CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts(status);

-- Teacher earnings ledger: one row per paid class.
--   held      = parent has paid, class not yet completed
--   available = class completed, waiting for a payout
--   paid_out  = included in a paid payout
--   reversed  = refunded / cancelled before completion
CREATE TABLE IF NOT EXISTS teacher_earnings (
  id SERIAL PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE RESTRICT,
  class_id INTEGER NOT NULL UNIQUE REFERENCES classes(id) ON DELETE RESTRICT,
  payment_id INTEGER NOT NULL UNIQUE REFERENCES payments(id) ON DELETE RESTRICT,
  gross_amount DECIMAL(10, 2) NOT NULL,
  commission_amount DECIMAL(10, 2) NOT NULL,
  net_amount DECIMAL(10, 2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'held'
    CHECK (status IN ('held', 'available', 'paid_out', 'reversed')),
  available_at TIMESTAMP,
  payout_id INTEGER REFERENCES payouts(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_teacher_earnings_teacher_status ON teacher_earnings(teacher_id, status);
CREATE INDEX IF NOT EXISTS idx_teacher_earnings_payout_id ON teacher_earnings(payout_id);

-- Activity log (already queried by /api/admin/activity-log)
CREATE TABLE IF NOT EXISTS activity_log (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(50),
  entity_id INTEGER,
  details JSONB,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_activity_log_created_at ON activity_log(created_at);
CREATE INDEX IF NOT EXISTS idx_activity_log_action ON activity_log(action);

-- Parent onboarding progress
ALTER TABLE parents ADD COLUMN IF NOT EXISTS onboarding_completed_at TIMESTAMP;

DROP TRIGGER IF EXISTS update_payouts_updated_at ON payouts;
CREATE TRIGGER update_payouts_updated_at BEFORE UPDATE ON payouts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_teacher_earnings_updated_at ON teacher_earnings;
CREATE TRIGGER update_teacher_earnings_updated_at BEFORE UPDATE ON teacher_earnings
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
