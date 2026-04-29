const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { verifyToken } = require('../middleware/auth');

// GET /api/listings - get all approved listings with search/filter
router.get('/', async (req, res) => {
  try {
    const { search, category, status, page = 1, limit = 12 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);

    let whereConditions = ['l.is_approved = true', 'l.is_flagged = false'];
    const values = [];
    let paramCount = 1;

    if (search) {
      whereConditions.push(`(l.title ILIKE $${paramCount} OR l.description ILIKE $${paramCount} OR $${paramCount} = ANY(l.tags))`);
      values.push(`%${search}%`);
      paramCount++;
    }

    if (category && ['item', 'skill'].includes(category)) {
      whereConditions.push(`l.category = $${paramCount++}`);
      values.push(category);
    }

    if (status && ['available', 'swapped', 'sold'].includes(status)) {
      whereConditions.push(`l.status = $${paramCount++}`);
      values.push(status);
    }

    const whereClause = `WHERE ${whereConditions.join(' AND ')}`;

    // Count total
    const countResult = await pool.query(
      `SELECT COUNT(*) FROM listings l ${whereClause}`,
      values
    );
    const total = parseInt(countResult.rows[0].count);

    // Fetch listings
    values.push(parseInt(limit));
    values.push(offset);
    const result = await pool.query(
      `SELECT l.*, u.full_name, u.profile_picture, u.department,
              (SELECT COUNT(*) FROM interactions WHERE listing_id = l.id) as interest_count
       FROM listings l
       JOIN users u ON l.user_id = u.id
       ${whereClause}
       ORDER BY l.created_at DESC
       LIMIT $${paramCount++} OFFSET $${paramCount++}`,
      values
    );

    res.json({
      listings: result.rows,
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / parseInt(limit))
      }
    });
  } catch (err) {
    console.error('Get listings error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/listings/my - get current user's listings
router.get('/my', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT l.*,
              (SELECT COUNT(*) FROM interactions WHERE listing_id = l.id) as interest_count
       FROM listings l
       WHERE l.user_id = $1
       ORDER BY l.created_at DESC`,
      [req.user.id]
    );

    res.json({ listings: result.rows });
  } catch (err) {
    console.error('Get my listings error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/listings/:id - get a single listing
router.get('/:id', async (req, res) => {
  try {
    // Increment view count
    await pool.query('UPDATE listings SET view_count = view_count + 1 WHERE id = $1', [req.params.id]);

    const result = await pool.query(
      `SELECT l.*, u.full_name, u.profile_picture, u.bio, u.department,
              u.skills_offered, u.year_of_study,
              (SELECT COUNT(*) FROM interactions WHERE listing_id = l.id) as interest_count
       FROM listings l
       JOIN users u ON l.user_id = u.id
       WHERE l.id = $1 AND l.is_flagged = false`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found.' });
    }

    res.json({ listing: result.rows[0] });
  } catch (err) {
    console.error('Get listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// POST /api/listings - create a new listing
router.post('/', verifyToken, async (req, res) => {
  const { title, description, category, listing_type, price, images, tags } = req.body;

  try {
    if (!title || !description || !category) {
      return res.status(400).json({ message: 'Title, description, and category are required.' });
    }

    if (!['item', 'skill'].includes(category)) {
      return res.status(400).json({ message: 'Category must be "item" or "skill".' });
    }

    const result = await pool.query(
      `INSERT INTO listings (user_id, title, description, category, listing_type, price, images, tags)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        req.user.id,
        title.trim(),
        description.trim(),
        category,
        listing_type || 'sale',
        price || null,
        images || [],
        tags || []
      ]
    );

    res.status(201).json({
      message: 'Listing submitted! It will appear after admin approval.',
      listing: result.rows[0]
    });
  } catch (err) {
    console.error('Create listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/listings/:id - update own listing
router.put('/:id', verifyToken, async (req, res) => {
  const { title, description, category, listing_type, price, images, tags, status } = req.body;

  try {
    // Check ownership
    const existing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found.' });
    }
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have permission to edit this listing.' });
    }

    const result = await pool.query(
      `UPDATE listings
       SET title = COALESCE($1, title),
           description = COALESCE($2, description),
           category = COALESCE($3, category),
           listing_type = COALESCE($4, listing_type),
           price = COALESCE($5, price),
           images = COALESCE($6, images),
           tags = COALESCE($7, tags),
           status = COALESCE($8, status),
           is_approved = false
       WHERE id = $9
       RETURNING *`,
      [title, description, category, listing_type, price, images, tags, status, req.params.id]
    );

    res.json({ message: 'Listing updated! Pending re-approval.', listing: result.rows[0] });
  } catch (err) {
    console.error('Update listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// DELETE /api/listings/:id - delete own listing
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const existing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found.' });
    }
    if (existing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You do not have permission to delete this listing.' });
    }

    await pool.query('DELETE FROM listings WHERE id = $1', [req.params.id]);
    res.json({ message: 'Listing deleted successfully.' });
  } catch (err) {
    console.error('Delete listing error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
