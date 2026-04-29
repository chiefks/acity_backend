const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { verifyToken, adminOnly } = require('../middleware/auth');

// All admin routes require auth + admin role
router.use(verifyToken, adminOnly);

// GET /api/admin/stats - platform activity overview
router.get('/stats', async (req, res) => {
  try {
    const [users, listings, interactions, messages, pendingListings] = await Promise.all([
      pool.query('SELECT COUNT(*) FROM users WHERE role = $1', ['student']),
      pool.query('SELECT COUNT(*) FROM listings'),
      pool.query('SELECT COUNT(*) FROM interactions'),
      pool.query('SELECT COUNT(*) FROM messages'),
      pool.query('SELECT COUNT(*) FROM listings WHERE is_approved = false AND is_flagged = false'),
    ]);

    const listingsByCategory = await pool.query(
      `SELECT category, COUNT(*) as count FROM listings GROUP BY category`
    );

    const listingsByStatus = await pool.query(
      `SELECT status, COUNT(*) as count FROM listings GROUP BY status`
    );

    const recentActivity = await pool.query(
      `SELECT 'listing' as type, title as detail, created_at FROM listings
       UNION ALL
       SELECT 'user' as type, full_name as detail, created_at FROM users
       ORDER BY created_at DESC LIMIT 10`
    );

    res.json({
      stats: {
        total_students: parseInt(users.rows[0].count),
        total_listings: parseInt(listings.rows[0].count),
        total_interactions: parseInt(interactions.rows[0].count),
        total_messages: parseInt(messages.rows[0].count),
        pending_approvals: parseInt(pendingListings.rows[0].count),
      },
      listings_by_category: listingsByCategory.rows,
      listings_by_status: listingsByStatus.rows,
      recent_activity: recentActivity.rows
    });
  } catch (err) {
    console.error('Admin stats error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/admin/listings - get all listings including unapproved
router.get('/listings', async (req, res) => {
  try {
    const { status = 'pending', page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let whereClause = '';
    const values = [];

    if (status === 'pending') {
      whereClause = 'WHERE l.is_approved = false AND l.is_flagged = false';
    } else if (status === 'approved') {
      whereClause = 'WHERE l.is_approved = true AND l.is_flagged = false';
    } else if (status === 'flagged') {
      whereClause = 'WHERE l.is_flagged = true';
    }

    values.push(parseInt(limit), offset);

    const result = await pool.query(
      `SELECT l.*, u.full_name, u.email, u.department
       FROM listings l
       JOIN users u ON l.user_id = u.id
       ${whereClause}
       ORDER BY l.created_at DESC
       LIMIT $1 OFFSET $2`,
      values
    );

    const countResult = await pool.query(
      `SELECT COUNT(*) FROM listings l ${whereClause}`,
      []
    );

    res.json({
      listings: result.rows,
      total: parseInt(countResult.rows[0].count)
    });
  } catch (err) {
    console.error('Admin get listings error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/admin/listings/:id/approve - approve a listing
router.put('/listings/:id/approve', async (req, res) => {
  try {
    const result = await pool.query(
      'UPDATE listings SET is_approved = true, is_flagged = false WHERE id = $1 RETURNING *',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found.' });
    }

    // Notify listing owner
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, reference_id, reference_type)
       VALUES ($1, 'listing_approved', 'Your listing has been approved! ✅', $2, $3, 'listing')`,
      [
        result.rows[0].user_id,
        `Your listing "${result.rows[0].title}" is now live on ACITY CONNECT.`,
        result.rows[0].id
      ]
    );

    res.json({ message: 'Listing approved!', listing: result.rows[0] });
  } catch (err) {
    console.error('Approve listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/admin/listings/:id/reject - reject/flag a listing
router.put('/listings/:id/reject', async (req, res) => {
  const { reason } = req.body;

  try {
    const result = await pool.query(
      'UPDATE listings SET is_flagged = true, flag_reason = $1, is_approved = false WHERE id = $2 RETURNING *',
      [reason || 'Violates community guidelines', req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found.' });
    }

    // Notify listing owner
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, reference_id, reference_type)
       VALUES ($1, 'listing_rejected', 'Your listing was not approved ❌', $2, $3, 'listing')`,
      [
        result.rows[0].user_id,
        `Your listing "${result.rows[0].title}" was rejected. Reason: ${reason || 'Violates community guidelines'}`,
        result.rows[0].id
      ]
    );

    res.json({ message: 'Listing rejected/flagged.', listing: result.rows[0] });
  } catch (err) {
    console.error('Reject listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// DELETE /api/admin/listings/:id - permanently delete a listing
router.delete('/listings/:id', async (req, res) => {
  try {
    const listing = await pool.query('SELECT * FROM listings WHERE id = $1', [req.params.id]);
    if (listing.rows.length === 0) return res.status(404).json({ message: 'Listing not found.' });

    await pool.query('DELETE FROM listings WHERE id = $1', [req.params.id]);

    res.json({ message: 'Listing deleted permanently.' });
  } catch (err) {
    console.error('Delete listing admin error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/admin/users - get all users
router.get('/users', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, email, role, department, year_of_study, is_active, created_at,
              (SELECT COUNT(*) FROM listings WHERE user_id = users.id) as listing_count
       FROM users
       ORDER BY created_at DESC`
    );

    res.json({ users: result.rows });
  } catch (err) {
    console.error('Admin get users error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/admin/users/:id/deactivate - deactivate a user
router.put('/users/:id/deactivate', async (req, res) => {
  try {
    if (parseInt(req.params.id) === req.user.id) {
      return res.status(400).json({ message: 'Cannot deactivate your own account.' });
    }

    const result = await pool.query(
      'UPDATE users SET is_active = false WHERE id = $1 RETURNING id, full_name, email',
      [req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: 'User not found.' });

    res.json({ message: 'User deactivated.', user: result.rows[0] });
  } catch (err) {
    console.error('Deactivate user error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/admin/users/:id/activate - reactivate a user
router.put('/users/:id/activate', async (req, res) => {
  try {
    const result = await pool.query(
      'UPDATE users SET is_active = true WHERE id = $1 RETURNING id, full_name, email',
      [req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: 'User not found.' });

    res.json({ message: 'User activated.', user: result.rows[0] });
  } catch (err) {
    console.error('Activate user error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
