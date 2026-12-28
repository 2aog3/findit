const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');

// Who may file each kind, as SQL, so the rules hold even if a request skips the controller.
const ALLOWED = {
  // anyone but the owner, while the item is open
  suspicious: "status = 'open' AND user_id <> ?",
  // only the approved claimant, while the item is claimed
  handover: `status = 'claimed' AND EXISTS (SELECT 1 FROM claims
    WHERE claims.item_id = items.id AND claims.claimant_id = ? AND claims.status = 'approved')`,
};

// Returns false if a rule failed; a second report of one kind by the same student throws ER_DUP_ENTRY.
async function create(itemId, reporterId, reason, kind = 'suspicious') {
  const [result] = await pool.execute(
    `INSERT INTO reports (item_id, reporter_id, kind, reason)
     SELECT id, ?, ?, ? FROM items WHERE id = ? AND ${ALLOWED[kind]}`,
    [reporterId, kind, reason, itemId, reporterId],
  );
  return result.affectedRows === 1;
}

// this student's report of this kind on this item, or null
async function findByReporter(itemId, reporterId, kind = 'suspicious') {
  const [rows] = await pool.execute(
    'SELECT id, reason, status, created_at FROM reports WHERE item_id = ? AND reporter_id = ? AND kind = ?',
    [itemId, reporterId, kind],
  );
  return rows[0] || null;
}

// Admin review list. The reporter's name and email are selected here and nowhere else; only admin routes call this.
// `status`: 'pending', 'dismissed', 'actioned' or '' for all.
async function searchForAdmin(status, { limit, offset = 0 }) {
  const where = status ? 'WHERE reports.status = ?' : '';
  const params = status ? [status] : [];
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM reports ${where}`, params);
  // query(), not execute(): prepared LIMIT ? misbehaves on some servers
  const [reports] = await pool.query(
    `SELECT reports.id, reports.item_id, reports.kind, reports.reason, reports.status, reports.created_at,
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

// one report with its item title, for the log and checks
async function findForAdmin(id, db = pool) {
  const [rows] = await db.execute(
    `SELECT reports.id, reports.item_id, reports.kind, reports.status, items.title AS item_title
     FROM reports JOIN items ON items.id = reports.item_id WHERE reports.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// only a pending report can be decided, once: a second click finds nothing
async function decide(id, status, db = pool) {
  const [result] = await db.execute(
    "UPDATE reports SET status = ? WHERE id = ? AND status = 'pending'",
    [status, id],
  );
  return result.affectedRows === 1;
}

// hiding an item settles its other suspicious reports; a handover problem still needs its own answer. Returns how many
async function actionPendingForItem(itemId, db = pool) {
  const [result] = await db.execute(
    "UPDATE reports SET status = 'actioned' WHERE item_id = ? AND status = 'pending' AND kind = 'suspicious'",
    [itemId],
  );
  return result.affectedRows;
}

module.exports = {
  create, findByReporter, searchForAdmin, findForAdmin, decide, actionPendingForItem,
};
