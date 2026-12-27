const pool = require('../config/db');

// Every query that reads or changes one notification also checks user_id, so a student can
// never reach another student's notification, whatever id is sent.

// rows: [{ userId, itemId, type, message }]
async function createMany(rows) {
  if (rows.length === 0) return;
  await pool.query(
    'INSERT INTO notifications (user_id, item_id, type, message) VALUES ?',
    [rows.map((row) => [row.userId, row.itemId, row.type, row.message])],
  );
}

async function countUnread(userId) {
  const [[{ total }]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND is_read = FALSE',
    [userId],
  );
  return total;
}

// One page, newest first, and how many there are in all.
async function listForUser(userId, { limit, offset = 0 }) {
  const [[{ total }]] = await pool.execute(
    'SELECT COUNT(*) AS total FROM notifications WHERE user_id = ?',
    [userId],
  );
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [notifications] = await pool.query(
    `SELECT id, item_id, type, message, is_read, created_at
     FROM notifications WHERE user_id = ?
     ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [userId, limit, offset],
  );
  return { notifications, total };
}

// Marks one notification read and returns it, or null if it is not this user's.
async function markRead(id, userId) {
  const [rows] = await pool.execute(
    'SELECT id, item_id FROM notifications WHERE id = ? AND user_id = ?',
    [id, userId],
  );
  if (rows.length === 0) return null;
  await pool.execute('UPDATE notifications SET is_read = TRUE WHERE id = ? AND user_id = ?', [id, userId]);
  return rows[0];
}

async function markAllRead(userId) {
  await pool.execute('UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE', [userId]);
}

module.exports = {
  createMany, countUnread, listForUser, markRead, markAllRead,
};
