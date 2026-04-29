// ════════════════════════════════════════════════════════
//  ACITY CONNECT — Seed Script
//  Run: node seed.js
//  Creates admin user with a verified bcrypt hash
// ════════════════════════════════════════════════════════

require('dotenv').config();
const bcrypt = require('bcryptjs');
const pool   = require('./config/db');

async function seed() {
  console.log('\n🌱 Running ACITY CONNECT seed script...\n');

  try {
    // ── Generate admin password hash ──────────────────────
    const adminPassword = 'Admin@1234';
    const hash = await bcrypt.hash(adminPassword, 10);

    // ── Insert admin user ─────────────────────────────────
    const res = await pool.query(`
      INSERT INTO users (full_name, email, password_hash, role, bio, department)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (email) DO UPDATE
        SET password_hash = EXCLUDED.password_hash,
            role = EXCLUDED.role
      RETURNING id, email, role
    `, [
      'Admin User',
      'admin@acity.edu.gh',
      hash,
      'admin',
      'Platform administrator for ACITY CONNECT.',
      'Administration'
    ]);

    console.log('✅ Admin user seeded:');
    console.log(`   Email   : admin@acity.edu.gh`);
    console.log(`   Password: Admin@1234`);
    console.log(`   Role    : admin`);
    console.log(`   DB ID   : ${res.rows[0].id}\n`);

    // ── Optional: seed demo student user ──────────────────
    const studentHash = await bcrypt.hash('Student@1234', 10);
    const stu = await pool.query(`
      INSERT INTO users (full_name, email, password_hash, role, department, year_of_study, bio,
                         skills_offered, skills_needed)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (email) DO NOTHING
      RETURNING id, email
    `, [
      'Demo Student',
      'demo@acity.edu.gh',
      studentHash,
      'student',
      'Computer Science',
      'Year 3',
      'CS student interested in web development and tutoring.',
      ['Python', 'JavaScript', 'React'],
      ['UI/UX Design', 'Data Structures']
    ]);

    if (stu.rows.length > 0) {
      console.log('✅ Demo student seeded:');
      console.log(`   Email   : demo@acity.edu.gh`);
      console.log(`   Password: Student@1234`);
    } else {
      console.log('ℹ️  Demo student already exists, skipped.');
    }

    console.log('\n🎉 Seed complete!\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    console.error(err);
    process.exit(1);
  }
}

seed();
