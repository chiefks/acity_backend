const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { verifyToken } = require('../middleware/auth');

// GET /api/users/:id - get a user's public profile
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, email, bio, department, year_of_study,
              profile_picture, skills_offered, skills_needed, created_at
       FROM users WHERE id = $1 AND is_active = true`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Get user's active listings count
    const listingsCount = await pool.query(
      'SELECT COUNT(*) FROM listings WHERE user_id = $1 AND is_approved = true',
      [req.params.id]
    );

    const user = result.rows[0];
    user.listings_count = parseInt(listingsCount.rows[0].count);

    res.json({ user });
  } catch (err) {
    console.error('Get user error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/users/profile - update own profile
router.put('/profile', verifyToken, async (req, res) => {
  const { full_name, bio, department, year_of_study, profile_picture, skills_offered, skills_needed } = req.body;

  try {
    // Build dynamic update query
    const updates = [];
    const values = [];
    let paramCount = 1;

    if (full_name !== undefined) { updates.push(`full_name = $${paramCount++}`); values.push(full_name.trim()); }
    if (bio !== undefined) { updates.push(`bio = $${paramCount++}`); values.push(bio); }
    if (department !== undefined) { updates.push(`department = $${paramCount++}`); values.push(department); }
    if (year_of_study !== undefined) { updates.push(`year_of_study = $${paramCount++}`); values.push(year_of_study); }
    if (profile_picture !== undefined) { updates.push(`profile_picture = $${paramCount++}`); values.push(profile_picture); }
    if (skills_offered !== undefined) { updates.push(`skills_offered = $${paramCount++}`); values.push(skills_offered); }
    if (skills_needed !== undefined) { updates.push(`skills_needed = $${paramCount++}`); values.push(skills_needed); }

    if (updates.length === 0) {
      return res.status(400).json({ message: 'No fields to update.' });
    }

    values.push(req.user.id);
    const query = `
      UPDATE users SET ${updates.join(', ')}
      WHERE id = $${paramCount}
      RETURNING id, full_name, email, bio, department, year_of_study,
                profile_picture, skills_offered, skills_needed
    `;

    const result = await pool.query(query, values);
    res.json({ message: 'Profile updated successfully!', user: result.rows[0] });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/users/:id/listings - get listings by a user
router.get('/:id/listings', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT l.*, u.full_name, u.profile_picture
       FROM listings l
       JOIN users u ON l.user_id = u.id
       WHERE l.user_id = $1 AND l.is_approved = true
       ORDER BY l.created_at DESC`,
      [req.params.id]
    );

    res.json({ listings: result.rows });
  } catch (err) {
    console.error('Get user listings error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
