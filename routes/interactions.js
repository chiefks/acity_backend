const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { verifyToken } = require('../middleware/auth');

// POST /api/interactions - express interest in a listing
router.post('/', verifyToken, async (req, res) => {
  const { listing_id, message } = req.body;

  try {
    if (!listing_id) {
      return res.status(400).json({ message: 'listing_id is required.' });
    }

    // Fetch listing and verify it exists and is available
    const listingResult = await pool.query(
      'SELECT * FROM listings WHERE id = $1 AND is_approved = true',
      [listing_id]
    );

    if (listingResult.rows.length === 0) {
      return res.status(404).json({ message: 'Listing not found or not approved.' });
    }

    const listing = listingResult.rows[0];

    // Cannot interact with own listing
    if (listing.user_id === req.user.id) {
      return res.status(400).json({ message: 'You cannot express interest in your own listing.' });
    }

    if (listing.status !== 'available') {
      return res.status(400).json({ message: 'This listing is no longer available.' });
    }

    // Check if interaction already exists
    const existing = await pool.query(
      'SELECT id FROM interactions WHERE listing_id = $1 AND sender_id = $2',
      [listing_id, req.user.id]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'You have already expressed interest in this listing.' });
    }

    // Create interaction
    const result = await pool.query(
      `INSERT INTO interactions (listing_id, sender_id, receiver_id, type, message)
       VALUES ($1, $2, $3, 'interest', $4)
       RETURNING *`,
      [listing_id, req.user.id, listing.user_id, message || null]
    );

    // Create notification for listing owner
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, reference_id, reference_type)
       VALUES ($1, 'new_interest', $2, $3, $4, 'interaction')`,
      [
        listing.user_id,
        'Someone is interested in your listing!',
        `${req.user.full_name} is interested in "${listing.title}"`,
        result.rows[0].id
      ]
    );

    res.status(201).json({
      message: 'Interest expressed successfully!',
      interaction: result.rows[0]
    });
  } catch (err) {
    console.error('Create interaction error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/interactions/my - get all my interactions (sent and received)
router.get('/my', verifyToken, async (req, res) => {
  try {
    // Interactions I sent
    const sent = await pool.query(
      `SELECT i.*, l.title as listing_title, l.category, l.status as listing_status,
              u.full_name as receiver_name, u.profile_picture as receiver_pic
       FROM interactions i
       JOIN listings l ON i.listing_id = l.id
       JOIN users u ON i.receiver_id = u.id
       WHERE i.sender_id = $1
       ORDER BY i.created_at DESC`,
      [req.user.id]
    );

    // Interactions I received
    const received = await pool.query(
      `SELECT i.*, l.title as listing_title, l.category, l.status as listing_status,
              u.full_name as sender_name, u.profile_picture as sender_pic
       FROM interactions i
       JOIN listings l ON i.listing_id = l.id
       JOIN users u ON i.sender_id = u.id
       WHERE i.receiver_id = $1
       ORDER BY i.created_at DESC`,
      [req.user.id]
    );

    res.json({ sent: sent.rows, received: received.rows });
  } catch (err) {
    console.error('Get interactions error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// PUT /api/interactions/:id - update interaction status (accept/reject)
router.put('/:id', verifyToken, async (req, res) => {
  const { status } = req.body;

  try {
    if (!['accepted', 'rejected', 'completed'].includes(status)) {
      return res.status(400).json({ message: 'Status must be accepted, rejected, or completed.' });
    }

    // Fetch interaction
    const result = await pool.query(
      'SELECT * FROM interactions WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Interaction not found.' });
    }

    const interaction = result.rows[0];

    // Only receiver can accept/reject
    if (interaction.receiver_id !== req.user.id) {
      return res.status(403).json({ message: 'Only the listing owner can respond to this request.' });
    }

    // Update interaction status
    const updated = await pool.query(
      'UPDATE interactions SET status = $1 WHERE id = $2 RETURNING *',
      [status, req.params.id]
    );

    // If accepted, update listing status to pending
    if (status === 'accepted') {
      await pool.query(
        'UPDATE listings SET status = $1 WHERE id = $2',
        ['pending', interaction.listing_id]
      );
    }

    // If completed, update listing status
    if (status === 'completed') {
      const listing = await pool.query('SELECT category FROM listings WHERE id = $1', [interaction.listing_id]);
      const newStatus = listing.rows[0]?.category === 'skill' ? 'swapped' : 'sold';
      await pool.query('UPDATE listings SET status = $1 WHERE id = $2', [newStatus, interaction.listing_id]);
    }

    // Notify sender
    const notifTitle = status === 'accepted' ? 'Your request was accepted! 🎉' :
                       status === 'rejected' ? 'Your request was declined.' :
                       'Trade/Exchange completed!';
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, reference_id, reference_type)
       VALUES ($1, $2, $3, $4, $5, 'interaction')`,
      [
        interaction.sender_id,
        `interaction_${status}`,
        notifTitle,
        `Your interest in the listing has been ${status}.`,
        interaction.id
      ]
    );

    res.json({ message: `Interaction ${status} successfully.`, interaction: updated.rows[0] });
  } catch (err) {
    console.error('Update interaction error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/interactions/listing/:listingId - get all interests for a listing (owner only)
router.get('/listing/:listingId', verifyToken, async (req, res) => {
  try {
    // Verify ownership
    const listing = await pool.query('SELECT user_id FROM listings WHERE id = $1', [req.params.listingId]);
    if (listing.rows.length === 0) return res.status(404).json({ message: 'Listing not found.' });
    if (listing.rows[0].user_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const result = await pool.query(
      `SELECT i.*, u.full_name, u.profile_picture, u.department, u.bio, u.skills_offered
       FROM interactions i
       JOIN users u ON i.sender_id = u.id
       WHERE i.listing_id = $1
       ORDER BY i.created_at DESC`,
      [req.params.listingId]
    );

    res.json({ interactions: result.rows });
  } catch (err) {
    console.error('Get listing interactions error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
