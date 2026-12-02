// Sign-in tracking for the admin Activity tab (sign-ins, failed sign-ins, last active).
// Never throws: activity logging must not break the request it describes.
const { query } = require('../db');

async function log(userId, action, { entityType = null, entityId = null, details = null } = {}) {
  try {
    await require('./ledger').logActivity(null, { userId: userId || null, action, entityType, entityId, details });
  } catch (error) {
    console.error('Activity log failed:', error.message);
  }
}

// Updates users.last_seen_at at most once every 5 minutes per user.
async function touch(userId) {
  try {
    await query(
      `UPDATE users SET last_seen_at = NOW()
       WHERE id = $1 AND (last_seen_at IS NULL OR last_seen_at < NOW() - INTERVAL '5 minutes')`,
      [userId]
    );
  } catch (error) {
    console.error('last_seen update failed:', error.message);
  }
}

// Client details stored with sign-ins: which app, and the IP (for spotting abuse).
function client(req) {
  const ua = req.get('user-agent') || '';
  const app = /CFNetwork|Darwin/i.test(ua) ? 'iPhone app' : /okhttp|Dalvik/i.test(ua) ? 'Android app' : 'Website';
  return { app, ip: (req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim() || null };
}

module.exports = { log, touch, client };
