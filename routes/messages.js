const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { verifyToken } = require('../middleware/auth');

// GET /api/messages/conversations - get all conversations for current user
router.get('/conversations', verifyToken, async (req, res) => {
  try {
    // Get latest message from each unique conversation
    const result = await pool.query(
      `SELECT DISTINCT ON (conversation_partner_id)
         conversation_partner_id,
         other_user.full_name as partner_name,
         other_user.profile_picture as partner_pic,
         m.content as last_message,
         m.created_at as last_message_at,
         m.is_read,
         m.sender_id as last_sender_id,
         (SELECT COUNT(*) FROM messages
          WHERE receiver_id = $1 AND sender_id = conversation_partner_id AND is_read = false) as unread_count
       FROM (
         SELECT CASE WHEN sender_id = $1 THEN receiver_id ELSE sender_id END as conversation_partner_id,
                id, content, created_at, is_read, sender_id
         FROM messages
         WHERE sender_id = $1 OR receiver_id = $1
       ) m
       JOIN users other_user ON other_user.id = m.conversation_partner_id
       ORDER BY conversation_partner_id, m.created_at DESC`,
      [req.user.id]
    );

    res.json({ conversations: result.rows });
  } catch (err) {
    console.error('Get conversations error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// GET /api/messages/:userId - get messages with a specific user
router.get('/:userId', verifyToken, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT m.*, u.full_name as sender_name, u.profile_picture as sender_pic
       FROM messages m
       JOIN users u ON m.sender_id = u.id
       WHERE (m.sender_id = $1 AND m.receiver_id = $2)
          OR (m.sender_id = $2 AND m.receiver_id = $1)
       ORDER BY m.created_at ASC`,
      [req.user.id, req.params.userId]
    );

    // Mark received messages as read
    await pool.query(
      'UPDATE messages SET is_read = true WHERE sender_id = $1 AND receiver_id = $2 AND is_read = false',
      [req.params.userId, req.user.id]
    );

    res.json({ messages: result.rows });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

// POST /api/messages - send a message
router.post('/', verifyToken, async (req, res) => {
  const { receiver_id, content, interaction_id } = req.body;

  try {
    if (!receiver_id || !content) {
      return res.status(400).json({ message: 'receiver_id and content are required.' });
    }

    if (receiver_id === req.user.id) {
      return res.status(400).json({ message: 'You cannot message yourself.' });
    }

    // Verify receiver exists
    const receiver = await pool.query('SELECT id FROM users WHERE id = $1 AND is_active = true', [receiver_id]);
    if (receiver.rows.length === 0) {
      return res.status(404).json({ message: 'Recipient not found.' });
    }

    const result = await pool.query(
      `INSERT INTO messages (sender_id, receiver_id, content, interaction_id)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [req.user.id, receiver_id, content.trim(), interaction_id || null]
    );

    // Create notification for receiver
    await pool.query(
      `INSERT INTO notifications (user_id, type, title, body, reference_id, reference_type)
       VALUES ($1, 'new_message', $2, $3, $4, 'message')`,
      [
        receiver_id,
        `New message from ${req.user.full_name}`,
        content.substring(0, 100),
        result.rows[0].id
      ]
    );

    res.status(201).json({ message: 'Message sent!', data: result.rows[0] });
  } catch (err) {
    console.error('Send message error:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
