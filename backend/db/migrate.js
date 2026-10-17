require('dotenv').config();
const { Client } = require('pg');
const fs = require('fs');
const path = require('path');
const { ssl } = require('./index');

// Applies schema.sql once (baseline), then every file in db/migrations in name order.
// Each migration runs in its own transaction and is recorded in schema_migrations.
async function migrate() {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl });

  try {
    await client.connect();
    console.log('Connected to database');

    const baseline = await client.query("SELECT to_regclass('public.users') AS t");
    if (!baseline.rows[0].t) {
      await client.query(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));
      console.log('Baseline schema created');
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const applied = new Set(
      (await client.query('SELECT name FROM schema_migrations')).rows.map(r => r.name)
    );
    const dir = path.join(__dirname, 'migrations');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();

    for (const file of files) {
      if (applied.has(file)) continue;
      await client.query('BEGIN');
      try {
        await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`Applied ${file}`);
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${err.message}`);
      }
    }

    const adminEmail = 'admin@taalimx.com';
    const adminCheck = await client.query('SELECT id FROM users WHERE email = $1', [adminEmail]);
    if (adminCheck.rows.length === 0) {
      const bcrypt = require('bcryptjs');
      const adminPassword = process.env.ADMIN_INITIAL_PASSWORD || 'changeme123';
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      await client.query(
        'INSERT INTO users (email, password_hash, role) VALUES ($1, $2, $3)',
        [adminEmail, passwordHash, 'admin']
      );
      console.log(`Admin user created: ${adminEmail} (change the password immediately)`);
    }

    console.log('Migration completed successfully');
  } catch (error) {
    console.error('Migration failed:', error.message);
    process.exitCode = 1;
  } finally {
    await client.end();
    await require('./index').pool.end();
  }
}

migrate();
