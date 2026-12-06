// Sets (or creates) the admin login and prints the new password.
// Usage: node scripts/set-admin-password.js [email] [password]
// With no password, a random one is generated.
require('dotenv').config();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Client } = require('pg');

(async () => {
  const email = (process.argv[2] || 'admin@taalimx.com').toLowerCase();
  const password = process.argv[3] || crypto.randomBytes(9).toString('base64url');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const client = new Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: false } });
  await client.connect();
  const hash = await bcrypt.hash(password, 10);
  const r = await client.query(
    `INSERT INTO users (email, password_hash, role, email_verified_at, password_changed_at)
     VALUES ($1, $2, 'admin', NOW(), NOW())
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin',
       email_verified_at = COALESCE(users.email_verified_at, NOW()), password_changed_at = NOW()
     RETURNING id, (xmax = 0) AS created`,
    [email, hash]
  );
  await client.end();
  console.log(`\n${r.rows[0].created ? 'Created' : 'Updated'} admin login (${local ? 'LOCAL' : 'remote'} database)`);
  console.log(`  Email:    ${email}`);
  console.log(`  Password: ${password}\n`);
})().catch((e) => { console.error(e.message); process.exit(1); });
