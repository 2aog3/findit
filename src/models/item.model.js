const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');
const MATCH = require('../config/matching');
const { likePattern } = require('./like-pattern');

const COLUMNS = `id, user_id, type, title, category, color, campus, building, spot, room,
  event_date, description, photo_path, status, is_hidden, created_at`;

async function create(item) {
  const [result] = await pool.execute(
    `INSERT INTO items
       (user_id, type, title, category, color, campus, building, spot, room, event_date, description,
        photo_path)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [item.userId, item.type, item.title, item.category, item.color, item.campus,
      item.building, item.spot, item.room || null, item.event_date, item.description, item.photoPath],
  );
  return result.insertId;
}

// Includes the reporter's name, never their email.
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT items.*, ${fullNameSql('users')} AS reporter_name
     FROM items JOIN users ON users.id = items.user_id
     WHERE items.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// The WHERE clause repeats the permission rules (own item, still open), so a
// status change between the check and the write cannot slip through.
async function update(id, ownerId, item) {
  const [result] = await pool.execute(
    `UPDATE items
     SET title = ?, category = ?, color = ?, campus = ?, building = ?, spot = ?,
         room = ?,
         event_date = ?, description = ?, photo_path = ?
     WHERE id = ? AND user_id = ? AND status = 'open'`,
    [item.title, item.category, item.color, item.campus, item.building, item.spot,
      item.room || null, item.event_date, item.description, item.photoPath, id, ownerId],
  );
  return result.affectedRows === 1;
}

async function remove(id, ownerId) {
  const [result] = await pool.execute(
    "DELETE FROM items WHERE id = ? AND user_id = ? AND status = 'open'",
    [id, ownerId],
  );
  return result.affectedRows === 1;
}

// Column names are written here; only the values come from the user.
function buildWhere(filters) {
  const conditions = ['is_hidden = FALSE'];
  const params = [];
  const add = (condition, ...values) => {
    conditions.push(condition);
    params.push(...values);
  };

  if (filters.q) add('(title LIKE ? OR description LIKE ?)', likePattern(filters.q), likePattern(filters.q));
  if (filters.type) add('type = ?', filters.type);
  if (filters.category) add('category = ?', filters.category);
  if (filters.color) add('color = ?', filters.color);
  if (filters.campus) add('campus = ?', filters.campus);
  if (filters.building) add('building = ?', filters.building);
  if (filters.spot) add('spot = ?', filters.spot);
  if (filters.room) add('room = ?', filters.room);
  if (filters.from) add('event_date >= ?', filters.from);
  if (filters.to) add('event_date <= ?', filters.to);
  if (filters.status && filters.status !== 'any') add('status = ?', filters.status);

  return { where: conditions.join(' AND '), params };
}

// One page of visible items, newest first, plus how many match in total.
async function search(filters, { limit, offset = 0 }) {
  const { where, params } = buildWhere(filters);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM items WHERE ${where}`, params);
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [items] = await pool.query(
    `SELECT ${COLUMNS} FROM items WHERE ${where}
     ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { items, total };
}

// Everything the user reported, including items an admin has hidden.
async function findByOwner(userId) {
  const [rows] = await pool.execute(
    `SELECT ${COLUMNS} FROM items WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

// The status guard in the WHERE clause is the transition rule: only a claimed item can be
// returned. ownerId limits it to the finder; pass null for an admin.
async function markReturned(id, ownerId) {
  const [result] = await pool.execute(
    `UPDATE items SET status = 'returned', returned_at = NOW()
     WHERE id = ? AND status = 'claimed' AND (? IS NULL OR user_id = ?)`,
    [id, ownerId, ownerId],
  );
  return result.affectedRows === 1;
}

// Open, visible items of the opposite type from another student, close enough in date
// to be a possible pair. This is only a prefilter: the match service scores them.
// Category is not filtered, because 60 points are possible without it.
async function findMatchCandidates(item) {
  const oppositeType = item.type === 'lost' ? 'found' : 'lost';
  // A found item may be up to a day older than the lost report it answers.
  const dateCondition = item.type === 'lost'
    ? 'event_date >= DATE_SUB(?, INTERVAL ? DAY)'
    : 'event_date <= DATE_ADD(?, INTERVAL ? DAY)';
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM items
     WHERE type = ? AND status = 'open' AND is_hidden = FALSE AND user_id <> ?
       AND ${dateCondition}
     ORDER BY ABS(DATEDIFF(event_date, ?)) ASC, id DESC
     LIMIT ?`,
    [oppositeType, item.user_id, item.event_date, MATCH.maxFoundBeforeLostDays,
      item.event_date, MATCH.maxCandidates],
  );
  return rows;
}

// Admin list: unlike browse it includes hidden items. Filters are all optional; the column names
// are written here, only the values come from the user.
//   visibility: 'visible', 'hidden' or 'flagged' (has a pending report); '' means all
async function searchForAdmin(filters, { limit, offset = 0 }) {
  const conditions = ['1 = 1'];
  const params = [];
  if (filters.q) {
    conditions.push('(items.title LIKE ? OR items.description LIKE ?)');
    params.push(likePattern(filters.q), likePattern(filters.q));
  }
  if (filters.type) { conditions.push('items.type = ?'); params.push(filters.type); }
  if (filters.status) { conditions.push('items.status = ?'); params.push(filters.status); }
  if (filters.category) { conditions.push('items.category = ?'); params.push(filters.category); }
  if (filters.visibility === 'visible') conditions.push('items.is_hidden = FALSE');
  if (filters.visibility === 'hidden') conditions.push('items.is_hidden = TRUE');
  if (filters.visibility === 'flagged') {
    conditions.push("EXISTS (SELECT 1 FROM reports WHERE reports.item_id = items.id AND reports.status = 'pending')");
  }
  const where = conditions.join(' AND ');

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM items WHERE ${where}`, params);
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [items] = await pool.query(
    `SELECT items.id, items.type, items.title, items.category, items.status, items.is_hidden,
            items.created_at, ${fullNameSql('users')} AS reporter_name,
            (SELECT COUNT(*) FROM reports WHERE reports.item_id = items.id AND reports.status = 'pending')
              AS pending_reports
     FROM items JOIN users ON users.id = items.user_id
     WHERE ${where}
     ORDER BY items.created_at DESC, items.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { items, total };
}

// The three admin writes below take `db`: the pool, or the connection of the admin service's
// transaction. The WHERE clause names the state the row must be in, so a double click or two
// admins at once change it once and the second gets false (and writes no log entry).
async function setHidden(id, hidden, db = pool) {
  const [result] = await db.execute(
    'UPDATE items SET is_hidden = ? WHERE id = ? AND is_hidden = ?',
    [hidden, id, !hidden],
  );
  return result.affectedRows === 1;
}

// Any status to any other (an admin override). returned_at follows the status. Returns the
// status the item had, or null if there is no such item or it already has this status.
async function setStatus(id, status, db = pool) {
  const [rows] = await db.execute('SELECT status FROM items WHERE id = ? FOR UPDATE', [id]);
  if (rows.length === 0 || rows[0].status === status) return null;
  await db.execute(
    "UPDATE items SET status = ?, returned_at = IF(? = 'returned', NOW(), NULL) WHERE id = ?",
    [status, status, id],
  );
  return rows[0].status;
}

// No owner or status check: this is the admin's delete. Claims, reports and the item's
// notifications go with it through the foreign keys; the photo files are the caller's job.
async function removeAny(id, db = pool) {
  const [result] = await db.execute('DELETE FROM items WHERE id = ?', [id]);
  return result.affectedRows === 1;
}

module.exports = {
  create, findById, update, remove, search, findByOwner, markReturned, findMatchCandidates,
  searchForAdmin, setHidden, setStatus, removeAny,
};
