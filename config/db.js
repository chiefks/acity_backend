const { Pool } = require('pg');
require('dotenv').config();

// ─────────────────────────────────────────────────────────────
//  DB Connection Strategy:
//  • LOCAL  (pgAdmin 4): uses individual host/user/pass/db vars
//  • RENDER (production): uses DATABASE_URL with SSL enabled
// ─────────────────────────────────────────────────────────────

let poolConfig;

if (process.env.DATABASE_URL) {
  // ── Render / Production ──────────────────────────────────
  poolConfig = {
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }, // Required by Render
  };
} else {
  // ── Local pgAdmin 4 ──────────────────────────────────────
  poolConfig = {
    host:     process.env.DB_HOST     || 'localhost',
    port:     parseInt(process.env.DB_PORT) || 5432,
    user:     process.env.DB_USER     || 'postgres',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME     || 'acityconnect',
    ssl:      false,
  };
}

const pool = new Pool(poolConfig);

pool.on('connect', () => {
  const env = process.env.DATABASE_URL ? 'Render (Production)' : 'pgAdmin 4 (Local)';
  console.log(`✅ Connected to PostgreSQL — ${env}`);
});

pool.on('error', (err) => {
  console.error('❌ Unexpected database error:', err);
  process.exit(-1);
});

module.exports = pool;
