const jwt = require('jsonwebtoken');
const { query } = require('../db');
const { touch } = require('../services/activity');

const auth = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      throw new Error('Authentication required');
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Get user from database
    const result = await query(
      'SELECT id, email, role, email_verified_at, password_changed_at, timezone FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (result.rows.length === 0) {
      throw new Error('User not found');
    }

    const { email_verified_at: verifiedAt, password_changed_at: changedAt, ...user } = result.rows[0];
    // Tokens issued before the last password change/reset are no longer valid
    if (changedAt && decoded.iat < Math.floor(new Date(changedAt).getTime() / 1000)) {
      throw new Error('Session expired');
    }

    req.user = { ...user, emailVerified: Boolean(verifiedAt) };
    touch(user.id); // last active, for the admin dashboard (fire and forget)
    req.token = token;
    
    next();
  } catch (error) {
    res.status(401).json({ error: 'Please authenticate' });
  }
};

// Role-based authorization middleware
const authorize = (roles = []) => {
  if (typeof roles === 'string') {
    roles = [roles];
  }

  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    if (roles.length && !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    next();
  };
};

module.exports = { auth, authorize };
