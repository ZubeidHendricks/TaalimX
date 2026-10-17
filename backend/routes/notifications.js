// In-app inbox and notification preferences (every role).
const express = require('express');
const Joi = require('joi');
const { query } = require('../db');
const { auth } = require('../middleware/auth');
const notifications = require('../services/notifications');
const whatsapp = require('../services/whatsapp');

const router = express.Router();
router.use(auth);

const publicNotification = (n) => ({
  id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, data: n.data,
  createdAt: n.created_at, readAt: n.read_at
});

router.get('/', async (req, res) => {
  try {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const before = req.query.before ? parseInt(req.query.before, 10) : null;
    const rows = (await query(
      `SELECT * FROM notifications WHERE user_id = $1 AND channel = 'in_app' AND ($2::int IS NULL OR id < $2)
       ORDER BY id DESC LIMIT $3`,
      [req.user.id, before, limit]
    )).rows;
    const unread = (await query(
      `SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`,
      [req.user.id]
    )).rows[0].n;
    res.json({ items: rows.map(publicNotification), unread, nextBefore: rows.length === limit ? rows[rows.length - 1].id : null });
  } catch (error) {
    console.error('Error listing notifications:', error);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

router.get('/unread-count', async (req, res) => {
  try {
    const n = (await query(
      `SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`,
      [req.user.id]
    )).rows[0].n;
    res.json({ unread: n });
  } catch (error) {
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

router.post('/read-all', async (req, res) => {
  try {
    await query(`UPDATE notifications SET read_at = NOW() WHERE user_id = $1 AND channel = 'in_app' AND read_at IS NULL`, [req.user.id]);
    res.json({ unread: 0 });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update notifications' });
  }
});

router.post('/:id/read', async (req, res) => {
  try {
    const result = await query(
      `UPDATE notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 AND user_id = $2 AND channel = 'in_app' RETURNING *`,
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Notification not found' });
    res.json(publicNotification(result.rows[0]));
  } catch (error) {
    res.status(500).json({ error: 'Failed to update notification' });
  }
});

router.get('/preferences', async (req, res) => {
  try {
    res.json(notifications.publicPreferences(await notifications.getPreferences(req.user.id)));
  } catch (error) {
    console.error('Error loading preferences:', error);
    res.status(500).json({ error: 'Failed to load preferences' });
  }
});

const prefsSchema = Joi.object({
  emailEnabled: Joi.boolean(),
  whatsappEnabled: Joi.boolean(),
  whatsappNumber: Joi.string().max(20).allow('', null),
  remindersEnabled: Joi.boolean()
});

router.put('/preferences', async (req, res) => {
  try {
    const { error, value } = prefsSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });
    const update = {};
    if (value.emailEnabled !== undefined) update.email_enabled = value.emailEnabled;
    if (value.remindersEnabled !== undefined) update.reminders_enabled = value.remindersEnabled;
    if (value.whatsappNumber !== undefined) {
      if (value.whatsappNumber) {
        const number = whatsapp.normaliseNumber(value.whatsappNumber);
        if (!number) return res.status(400).json({ error: 'Enter your WhatsApp number with the country code, e.g. +61 412 345 678' });
        update.whatsapp_number = number;
      } else {
        update.whatsapp_number = null;
      }
    }
    if (value.whatsappEnabled !== undefined) update.whatsapp_enabled = value.whatsappEnabled;
    const current = await notifications.getPreferences(req.user.id);
    if ((update.whatsapp_enabled ?? current.whatsapp_enabled) && !(update.whatsapp_number !== undefined ? update.whatsapp_number : current.whatsapp_number)) {
      return res.status(400).json({ error: 'Add your WhatsApp number to turn on WhatsApp messages' });
    }
    res.json(notifications.publicPreferences(await notifications.setPreferences(req.user.id, update)));
  } catch (error) {
    console.error('Error saving preferences:', error);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

module.exports = router;
