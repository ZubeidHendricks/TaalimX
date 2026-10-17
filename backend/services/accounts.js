// Email verification and password reset tokens (single use, stored as SHA-256 hashes).
const crypto = require('crypto');
const { query } = require('../db');
const notifications = require('./notifications');

const TTL_MINUTES = { password_reset: 60, email_verify: 60 * 48 };
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const frontendUrl = () => (process.env.FRONTEND_URL || 'http://localhost:3001').replace(/\/$/, '');

async function createToken(userId, purpose) {
  const token = crypto.randomBytes(32).toString('base64url');
  // A new token replaces any earlier unused ones for the same purpose
  await query(`UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL`, [userId, purpose]);
  await query(
    `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
     VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)`,
    [userId, purpose, hash(token), String(TTL_MINUTES[purpose])]
  );
  return token;
}

// Marks the token used and returns its user id, or null if invalid/expired/used.
async function consumeToken(client, token, purpose) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const result = await client.query(
    `UPDATE auth_tokens SET used_at = NOW()
     WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > NOW()
     RETURNING user_id`,
    [hash(token), purpose]
  );
  return result.rows[0]?.user_id || null;
}

async function firstName(userId) {
  const row = (await query(
    `SELECT COALESCE(t.first_name, p.first_name) AS first_name FROM users u
     LEFT JOIN teachers t ON t.user_id = u.id LEFT JOIN parents p ON p.user_id = u.id WHERE u.id = $1`, [userId]
  )).rows[0];
  return row?.first_name || 'there';
}

async function sendVerification(userId) {
  const token = await createToken(userId, 'email_verify');
  await notifications.sendAccountEmail(userId, {
    type: 'email_verify',
    title: 'Confirm your email',
    body: `Assalamu alaykum ${await firstName(userId)},\n\nPlease confirm your email address so we can send you lesson reminders and receipts. This link is valid for 48 hours.`,
    link: `${frontendUrl()}/verify-email?token=${token}`,
    actionLabel: 'Confirm email'
  });
}

async function sendPasswordReset(userId) {
  const token = await createToken(userId, 'password_reset');
  await notifications.sendAccountEmail(userId, {
    type: 'password_reset',
    title: 'Reset your password',
    body: `Assalamu alaykum ${await firstName(userId)},\n\nWe received a request to reset your TaalimX password. This link is valid for 1 hour. If you didn't ask for this, you can ignore this email.`,
    link: `${frontendUrl()}/reset-password?token=${token}`,
    actionLabel: 'Choose a new password'
  });
}

module.exports = { createToken, consumeToken, sendVerification, sendPasswordReset, hash };
