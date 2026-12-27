const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');

// `db` is the pool, or the connection of a transaction: the admin service writes the log in the
// same transaction as the change, so a change without its entry (or the reverse) cannot happen.
async function record({
  adminId, action, targetType, targetId, summary,
}, db = pool) {
  await db.execute(
    `INSERT INTO admin_actions (admin_id, action, target_type, target_id, summary)
     VALUES (?, ?, ?, ?, ?)`,
    [adminId, action, targetType, targetId, summary],
  );
}

// Newest first. The id breaks ties between two actions in the same second.
async function findRecent(limit) {
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [rows] = await pool.query(
    `SELECT admin_actions.id, admin_actions.action, admin_actions.target_type, admin_actions.target_id,
            admin_actions.summary, admin_actions.created_at, ${fullNameSql('users')} AS admin_name
     FROM admin_actions JOIN users ON users.id = admin_actions.admin_id
     ORDER BY admin_actions.created_at DESC, admin_actions.id DESC LIMIT ?`,
    [limit],
  );
  return rows;
}

module.exports = { record, findRecent };
