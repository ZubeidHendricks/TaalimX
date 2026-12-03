const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Joi = require('joi');
const { query, transaction } = require('../db');
const activity = require('../services/activity');
const rateLimit = require('express-rate-limit');
const { auth } = require('../middleware/auth');
const accounts = require('../services/accounts');
const accountDeletion = require('../services/accountDeletion');
const time = require('../services/time');

const router = express.Router();

// Stricter limits for endpoints that send email
const emailLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Too many requests. Please try again in a few minutes.' } });

const signToken = (user) => jwt.sign(
  { userId: user.id, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: process.env.JWT_EXPIRY || '7d' }
);

// Validation schemas
const registerSchema = Joi.object({
  email: Joi.string().email().required(),
  password: Joi.string().min(8).required(),
  role: Joi.string().valid('teacher', 'parent').required(),
  firstName: Joi.string().required(),
  lastName: Joi.string().required(),
  phoneNumber: Joi.string().required(),
  // IANA timezone from the device, e.g. 'Australia/Sydney'
  timezone: Joi.string().max(64).optional()
});

const loginSchema = Joi.object({
  // Any stored address may sign in (no TLD list check, e.g. demo *.local accounts)
  email: Joi.string().email({ tlds: { allow: false } }).required(),
  password: Joi.string().required(),
  timezone: Joi.string().max(64).optional()
});

// Register new user
router.post('/register', async (req, res) => {
  try {
    const { error, value } = registerSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { email, password, role, firstName, lastName, phoneNumber } = value;
    const timezone = time.isValidTimezone(value.timezone) ? value.timezone : time.DEFAULT_TZ;

    // Check if user already exists
    const existingUser = await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (existingUser.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Start transaction
    const result = await transaction(async (client) => {
      // Create user
      const userResult = await client.query(
        'INSERT INTO users (email, password_hash, role, timezone) VALUES ($1, $2, $3, $4) RETURNING id, email, role, timezone',
        [email, passwordHash, role, timezone]
      );
      const user = userResult.rows[0];

      // Create role-specific record
      if (role === 'teacher') {
        await client.query(
          // Teaching hours start out in the teacher's own timezone; they can change the currency when setting a price
          `INSERT INTO teachers (user_id, first_name, last_name, email, phone_number, id_number, timezone, currency)
           VALUES ($1, $2, $3, $4, $5, $6, $7,
                   COALESCE((SELECT value #>> '{}' FROM platform_settings WHERE key = 'default_currency'), 'USD'))`,
          [user.id, firstName, lastName, email, phoneNumber, '', timezone] // ID number will be updated later
        );
      } else if (role === 'parent') {
        await client.query(
          `INSERT INTO parents (user_id, first_name, last_name, email, phone_number) 
           VALUES ($1, $2, $3, $4, $5)`,
          [user.id, firstName, lastName, email, phoneNumber]
        );
      }

      return user;
    });

    accounts.sendVerification(result.id).catch(err => console.error('Verification email failed:', err.message));

    res.status(201).json({
      user: {
        id: result.id,
        email: result.email,
        role: result.role,
        emailVerified: false,
        timezone: result.timezone
      },
      token: signToken(result)
    });

  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { error, value } = loginSchema.validate(req.body);
    if (error) {
      return res.status(400).json({ error: error.details[0].message });
    }

    const { email, password } = value;

    // Get user
    const userResult = await query(
      'SELECT id, email, password_hash, role, email_verified_at, timezone FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );

    if (userResult.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = userResult.rows[0];

    // Check password
    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      activity.log(user.id, 'login_failed', { details: activity.client(req) });
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    query('UPDATE users SET last_login_at = NOW(), last_seen_at = NOW() WHERE id = $1', [user.id])
      .catch(e => console.error('last_login update failed:', e.message));
    activity.log(user.id, 'login', { details: activity.client(req) });

    // Keep the stored timezone current (used for emails and reminders)
    if (time.isValidTimezone(value.timezone) && value.timezone !== user.timezone) {
      await query('UPDATE users SET timezone = $2 WHERE id = $1', [user.id, value.timezone]);
      user.timezone = value.timezone;
    }

    res.json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        emailVerified: Boolean(user.email_verified_at),
        timezone: user.timezone
      },
      token: signToken(user)
    });

  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// The device reports its timezone (e.g. after travelling); used for emails and reminders
router.put('/timezone', auth, async (req, res) => {
  const { timezone } = req.body || {};
  if (!time.isValidTimezone(timezone)) return res.status(400).json({ error: 'Unknown timezone' });
  await query('UPDATE users SET timezone = $2 WHERE id = $1', [req.user.id, timezone]);
  res.json({ timezone });
});

// Get current user
router.get('/me', auth, async (req, res) => {
  try {
    let profileData;
    
    if (req.user.role === 'teacher') {
      const result = await query(
        'SELECT * FROM teachers WHERE user_id = $1',
        [req.user.id]
      );
      profileData = result.rows[0];
    } else if (req.user.role === 'parent') {
      const result = await query(
        'SELECT * FROM parents WHERE user_id = $1',
        [req.user.id]
      );
      profileData = result.rows[0];
    }

    res.json({
      user: req.user,
      profile: profileData
    });

  } catch (error) {
    console.error('Get user error:', error);
    res.status(500).json({ error: 'Failed to get user data' });
  }
});

// Change password
router.post('/change-password', auth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password required' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters' });
    }

    // Get current password hash
    const userResult = await query(
      'SELECT password_hash FROM users WHERE id = $1',
      [req.user.id]
    );

    const user = userResult.rows[0];

    // Verify current password
    const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    // Hash new password
    const salt = await bcrypt.genSalt(10);
    const newPasswordHash = await bcrypt.hash(newPassword, salt);

    // Update password. Older sessions stop working; this one gets a fresh token.
    await query(
      'UPDATE users SET password_hash = $1, password_changed_at = NOW() WHERE id = $2',
      [newPasswordHash, req.user.id]
    );

    res.json({ message: 'Password updated successfully', token: signToken(req.user) });

  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

// Delete your own account (personal details are erased; the password confirms it's really you)
router.post('/delete-account', auth, async (req, res) => {
  try {
    const { password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Enter your password to confirm' });

    const userResult = await query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    const valid = await bcrypt.compare(password, userResult.rows[0]?.password_hash || '');
    if (!valid) return res.status(403).json({ error: 'That password isn’t right' });

    await accountDeletion.deleteAccount(req.user);
    res.json({ message: 'Your account has been deleted' });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error('Delete account error:', error);
    res.status(500).json({ error: 'Failed to delete account' });
  }
});

// Whether the account can be deleted right now (so the apps can explain before asking for a password)
router.get('/delete-account', auth, async (req, res) => {
  try {
    const reason = await accountDeletion.blocker(req.user);
    res.json({ canDelete: !reason, reason });
  } catch (error) {
    console.error('Delete account check error:', error);
    res.status(500).json({ error: 'Failed to check account' });
  }
});

// ---------- Email verification ----------

router.post('/verify-email', async (req, res) => {
  try {
    const userId = await transaction(async (client) => {
      const id = await accounts.consumeToken(client, req.body?.token, 'email_verify');
      if (id) await client.query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = $1', [id]);
      return id;
    });
    if (!userId) return res.status(400).json({ error: 'This link is invalid or has expired', code: 'INVALID_TOKEN' });
    res.json({ verified: true });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Failed to verify email' });
  }
});

router.post('/resend-verification', emailLimiter, auth, async (req, res) => {
  try {
    if (req.user.emailVerified) return res.json({ verified: true });
    await accounts.sendVerification(req.user.id);
    res.json({ sent: true });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Failed to send verification email' });
  }
});

// ---------- Password reset ----------

router.post('/forgot-password', emailLimiter, async (req, res) => {
  try {
    const { error, value } = Joi.object({ email: Joi.string().email({ tlds: { allow: false } }).required() }).validate(req.body);
    if (error) return res.status(400).json({ error: 'Enter a valid email address' });
    const user = (await query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [value.email])).rows[0];
    // Same answer whether or not the account exists, so emails can't be probed
    if (user) await accounts.sendPasswordReset(user.id);
    res.json({ message: 'If an account exists for that email, we sent a link to reset the password.' });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ error: 'Failed to start password reset' });
  }
});

const resetSchema = Joi.object({
  token: Joi.string().min(20).max(100).required(),
  password: Joi.string().min(8).max(200).required()
});

router.post('/reset-password', async (req, res) => {
  try {
    const { error, value } = resetSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const passwordHash = await bcrypt.hash(value.password, 10);
    const user = await transaction(async (client) => {
      const id = await accounts.consumeToken(client, value.token, 'password_reset');
      if (!id) return null;
      // Resetting via email also proves the address; all older sessions are signed out
      return (await client.query(
        `UPDATE users SET password_hash = $2, password_changed_at = NOW(),
                email_verified_at = COALESCE(email_verified_at, NOW())
         WHERE id = $1 RETURNING id, email, role`,
        [id, passwordHash]
      )).rows[0];
    });
    if (!user) return res.status(400).json({ error: 'This link is invalid or has expired', code: 'INVALID_TOKEN' });
    res.json({ message: 'Password updated. You can sign in now.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

module.exports = router;
