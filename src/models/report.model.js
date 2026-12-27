const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');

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

// Admin review list. The reporter's name and email are selected here and only here: this model
// function is called from admin routes only, and nothing on a student page reads them.
// `status` is 'pending', 'dismissed', 'actioned' or '' for all.
async function searchForAdmin(status, { limit, offset = 0 }) {
  const where = status ? 'WHERE reports.status = ?' : '';
  const params = status ? [status] : [];
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM reports ${where}`, params);
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [reports] = await pool.query(
    `SELECT reports.id, reports.item_id, reports.reason, reports.status, reports.created_at,
            items.title AS item_title, items.type AS item_type, items.is_hidden AS item_is_hidden,
            items.photo_path IS NOT NULL AS item_has_photo,
            ${fullNameSql('owner')} AS owner_name,
            ${fullNameSql('reporter')} AS reporter_name, reporter.email AS reporter_email
     FROM reports
     JOIN items ON items.id = reports.item_id
     JOIN users AS owner ON owner.id = items.user_id
     JOIN users AS reporter ON reporter.id = reports.reporter_id
     ${where}
     ORDER BY reports.created_at DESC, reports.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { reports, total };
}

// One report with its item title, for the log entry and the checks.
async function findForAdmin(id, db = pool) {
  const [rows] = await db.execute(
    `SELECT reports.id, reports.item_id, reports.status, items.title AS item_title
     FROM reports JOIN items ON items.id = reports.item_id WHERE reports.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// Only a pending report can be decided, once: the second click finds nothing to change.
async function decide(id, status, db = pool) {
  const [result] = await db.execute(
    "UPDATE reports SET status = ? WHERE id = ? AND status = 'pending'",
    [status, id],
  );
  return result.affectedRows === 1;
}

// Hiding an item settles every other open report on it, so none is left pending for
// an item that is already hidden. Returns how many were settled.
async function actionPendingForItem(itemId, db = pool) {
  const [result] = await db.execute(
    "UPDATE reports SET status = 'actioned' WHERE item_id = ? AND status = 'pending'",
    [itemId],
  );
  return result.affectedRows;
}

module.exports = {
  create, findByReporter, searchForAdmin, findForAdmin, decide, actionPendingForItem,
};
