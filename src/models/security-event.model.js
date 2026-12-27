const pool = require('../config/db');

async function create({ userId = null, event, ip = null, detail = '' }) {
  await pool.execute(
    'INSERT INTO security_events (user_id, event, ip, detail) VALUES (?, ?, ?, ?)',
    [userId, event, ip, detail],
  );
}

// query(), not execute(): prepared LIMIT ? misbehaves on some servers
async function findPage({ limit, offset }) {
  const [rows] = await pool.query(
    `SELECT e.id, e.event, e.ip, e.detail, e.created_at, e.user_id, u.email
     FROM security_events e LEFT JOIN users u ON u.id = e.user_id
     ORDER BY e.id DESC LIMIT ? OFFSET ?`,
    [limit, offset],
  );
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM security_events');
  return { events: rows, total };
}

module.exports = { create, findPage };
