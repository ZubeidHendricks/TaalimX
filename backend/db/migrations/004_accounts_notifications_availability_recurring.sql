-- Accounts (email verification, password reset), notifications (in-app / email / WhatsApp),
-- teacher availability in South African time, and weekly recurring lessons on a saved card.

-- ---------- Accounts ----------
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP,
  ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMP;

-- Single-use tokens. Only a SHA-256 hash of the token is stored.
CREATE TABLE IF NOT EXISTS auth_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose VARCHAR(20) NOT NULL CHECK (purpose IN ('password_reset', 'email_verify')),
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id, purpose);

-- ---------- Notifications ----------
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  whatsapp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  whatsapp_number VARCHAR(20),              -- E.164, e.g. +27821234567
  reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Outbox: every notification is one row per channel, delivered by the scheduler.
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel VARCHAR(20) NOT NULL CHECK (channel IN ('in_app', 'email', 'whatsapp')),
  type VARCHAR(50) NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  data JSONB NOT NULL DEFAULT '{}',
  status VARCHAR(20) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  dedupe_key VARCHAR(200),
  send_after TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TIMESTAMP,
  read_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe ON notifications(dedupe_key, channel) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_outbox ON notifications(send_after) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_notifications_inbox ON notifications(user_id, created_at DESC) WHERE channel = 'in_app';

-- ---------- Teacher availability (local times in Africa/Johannesburg) ----------
ALTER TABLE teachers ADD COLUMN IF NOT EXISTS timezone VARCHAR(50) NOT NULL DEFAULT 'Africa/Johannesburg';

CREATE TABLE IF NOT EXISTS teacher_availability (
  id SERIAL PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = Sunday
  start_minute SMALLINT NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute SMALLINT NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (end_minute > start_minute)
);
CREATE INDEX IF NOT EXISTS idx_teacher_availability_teacher ON teacher_availability(teacher_id, weekday);

CREATE TABLE IF NOT EXISTS teacher_time_off (
  id SERIAL PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  starts_at TIMESTAMP NOT NULL,
  ends_at TIMESTAMP NOT NULL,
  reason VARCHAR(200),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_teacher_time_off_teacher ON teacher_time_off(teacher_id, ends_at);

-- ---------- Weekly recurring lessons ----------
CREATE TABLE IF NOT EXISTS class_series (
  id SERIAL PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
  subject VARCHAR(100) NOT NULL,
  delivery_mode VARCHAR(20) NOT NULL DEFAULT 'online' CHECK (delivery_mode IN ('online', 'in_person')),
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),     -- in the series timezone
  start_minute SMALLINT NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  duration_minutes SMALLINT NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  timezone VARCHAR(50) NOT NULL DEFAULT 'Africa/Johannesburg',
  starts_on DATE NOT NULL,
  ends_on DATE,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  generated_until DATE,
  cancelled_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_class_series_active ON class_series(status) WHERE status = 'active';

ALTER TABLE classes ADD COLUMN IF NOT EXISTS series_id INTEGER REFERENCES class_series(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_classes_series ON classes(series_id);
-- One class per series occurrence, even if generation runs twice
CREATE UNIQUE INDEX IF NOT EXISTS idx_classes_series_start ON classes(series_id, start_time) WHERE series_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_classes_teacher_time ON classes(teacher_id, start_time);

INSERT INTO platform_settings (key, value) VALUES
  ('recurring_weeks_ahead', '4'),
  ('default_availability_start', '"08:00"'),
  ('default_availability_end', '"20:00"')
ON CONFLICT (key) DO NOTHING;

DROP TRIGGER IF EXISTS update_notification_preferences_updated_at ON notification_preferences;
CREATE TRIGGER update_notification_preferences_updated_at BEFORE UPDATE ON notification_preferences
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS update_class_series_updated_at ON class_series;
CREATE TRIGGER update_class_series_updated_at BEFORE UPDATE ON class_series
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Existing accounts predate verification; treat them as verified.
UPDATE users SET email_verified_at = COALESCE(email_verified_at, created_at, NOW()) WHERE email_verified_at IS NULL;
