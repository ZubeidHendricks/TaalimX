// Self-service account deletion (App Store guideline 5.1.1(v)).
// Classes, payments and earnings must survive for accounting, so instead of deleting rows we
// strip every piece of personal information, lock the login, and end all sessions.
const crypto = require('crypto');
const { query, transaction } = require('../db');

const fail = (status, message) => Object.assign(new Error(message), { status });

// What would stop deletion right now. Returns a message, or null if the account can go.
async function blocker(user) {
  if (user.role === 'admin') return 'Admin accounts can’t be deleted from the app.';

  if (user.role === 'parent') {
    const r = await query(
      `SELECT COUNT(*)::int AS n FROM classes c
       JOIN students s ON s.id = c.student_id JOIN parents p ON p.id = s.parent_id
       WHERE p.user_id = $1 AND c.status IN ('scheduled', 'confirmed')`,
      [user.id]
    );
    if (r.rows[0].n > 0) {
      return `You have ${r.rows[0].n} class${r.rows[0].n === 1 ? '' : 'es'} that ${r.rows[0].n === 1 ? 'isn’t' : 'aren’t'} finished yet. Cancel ${r.rows[0].n === 1 ? 'it' : 'them'}, or wait until ${r.rows[0].n === 1 ? 'it’s' : 'they’re'} completed, then try again.`;
    }
  }

  if (user.role === 'teacher') {
    const r = await query(
      `SELECT
         (SELECT COUNT(*) FROM classes c WHERE c.teacher_id = t.id AND c.status IN ('scheduled', 'confirmed'))::int AS classes,
         (SELECT COUNT(*) FROM teacher_earnings e WHERE e.teacher_id = t.id AND e.status IN ('held', 'available'))::int AS earnings,
         (SELECT COUNT(*) FROM payouts p WHERE p.teacher_id = t.id AND p.status IN ('pending', 'processing'))::int AS payouts
       FROM teachers t WHERE t.user_id = $1`,
      [user.id]
    );
    const row = r.rows[0];
    if (row?.classes > 0) return 'You still have classes that aren’t finished. Complete or cancel them first, then try again.';
    if (row?.earnings > 0 || row?.payouts > 0) {
      return 'You have earnings that haven’t been paid out yet. Contact support so we can pay you, then we’ll delete your account.';
    }
  }
  return null;
}

async function deleteAccount(user) {
  const reason = await blocker(user);
  if (reason) throw fail(409, reason);

  const placeholderEmail = `deleted-${user.id}-${crypto.randomBytes(4).toString('hex')}@deleted.invalid`;
  // Not a bcrypt hash, so no password can ever match it.
  const lockedHash = `!deleted:${crypto.randomBytes(16).toString('hex')}`;

  await transaction(async (client) => {
    // Lock the login and end every session (tokens issued before password_changed_at are rejected)
    await client.query(
      `UPDATE users SET email = $2, password_hash = $3, password_changed_at = NOW() + INTERVAL '2 seconds',
              email_verified_at = NULL, timezone = NULL WHERE id = $1`,
      [user.id, placeholderEmail, lockedHash]
    );
    await client.query('DELETE FROM auth_tokens WHERE user_id = $1', [user.id]);
    await client.query('DELETE FROM notification_preferences WHERE user_id = $1', [user.id]);
    await client.query(`DELETE FROM notifications WHERE user_id = $1 AND status = 'pending'`, [user.id]);

    if (user.role === 'parent') {
      const p = await client.query(
        `UPDATE parents SET first_name = 'Deleted', last_name = 'user', phone_number = '', email = $2,
                address = NULL, stripe_customer_id = NULL
         WHERE user_id = $1 RETURNING id`,
        [user.id, placeholderEmail]
      );
      const parentId = p.rows[0]?.id;
      if (parentId) {
        await client.query(
          `UPDATE students SET first_name = 'Deleted', last_name = 'child', date_of_birth = '1900-01-01',
                  school_name = NULL, grade = NULL
           WHERE parent_id = $1`,
          [parentId]
        );
        await client.query(
          `UPDATE payment_methods SET provider_token = NULL, status = 'removed', is_default = FALSE WHERE parent_id = $1`,
          [parentId]
        );
        await client.query(
          `UPDATE class_series SET status = 'cancelled', cancelled_at = NOW() WHERE parent_id = $1 AND status <> 'cancelled'`,
          [parentId]
        );
      }
    }

    if (user.role === 'teacher') {
      const t = await client.query(
        `UPDATE teachers SET first_name = 'Deleted', last_name = 'teacher', id_number = 'deleted', phone_number = '',
                email = $2, address = NULL, drivers_license_number = NULL, drivers_license_expiry = NULL,
                police_clearance_number = NULL, police_clearance_expiry = NULL, cv_url = NULL,
                id_document_url = NULL, police_clearance_url = NULL, bio = NULL,
                bank_name = NULL, bank_account_holder = NULL, bank_account_number = NULL, bank_branch_code = NULL,
                bank_account_type = NULL, bank_country = NULL, bank_swift = NULL,
                status = 'rejected'
         WHERE user_id = $1 RETURNING id`,
        [user.id, placeholderEmail]
      );
      const teacherId = t.rows[0]?.id;
      if (teacherId) {
        await client.query('DELETE FROM teacher_availability WHERE teacher_id = $1', [teacherId]);
        await client.query('DELETE FROM teacher_qualifications WHERE teacher_id = $1', [teacherId]);
        await client.query(
          `UPDATE class_series SET status = 'cancelled', cancelled_at = NOW() WHERE teacher_id = $1 AND status <> 'cancelled'`,
          [teacherId]
        );
      }
    }

    await client.query(
      `INSERT INTO activity_log (user_id, action, details) VALUES ($1, 'account_deleted', $2)`,
      [user.id, JSON.stringify({ role: user.role })]
    );
  });
}

module.exports = { deleteAccount, blocker };
