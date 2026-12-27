const pool = require('../config/db');

// The WHERE clause repeats the rule "not your own item", so it holds even if a request
// skips the controller's check. Returns false if the rule failed. A second report by the
// same student throws ER_DUP_ENTRY (the unique key on item and reporter).
async function create(itemId, reporterId, reason) {
  const [result] = await pool.execute(
    `INSERT INTO reports (item_id, reporter_id, reason)
     SELECT id, ?, ? FROM items WHERE id = ? AND user_id <> ?`,
    [reporterId, reason, itemId, reporterId],
  );
  return result.affectedRows === 1;
}

// The report this student made on this item, or null. Never another student's.
async function findByReporter(itemId, reporterId) {
  const [rows] = await pool.execute(
    'SELECT id, reason, status, created_at FROM reports WHERE item_id = ? AND reporter_id = ?',
    [itemId, reporterId],
  );
  return rows[0] || null;
}

module.exports = { create, findByReporter };
