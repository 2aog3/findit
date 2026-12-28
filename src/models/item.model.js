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

// includes the reporter's name, never their email
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT items.*, ${fullNameSql('users')} AS reporter_name
     FROM items JOIN users ON users.id = items.user_id
     WHERE items.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// the WHERE repeats the rules (own item, still open), so a status change between check and write cannot slip through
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

// column names are ours, only values come from the user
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

// one page of visible items, newest first, plus the total
async function search(filters, { limit, offset = 0 }) {
  const { where, params } = buildWhere(filters);
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM items WHERE ${where}`, params);
  // query(), not execute(): prepared LIMIT ? misbehaves on some servers
  const [items] = await pool.query(
    `SELECT ${COLUMNS} FROM items WHERE ${where}
     ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { items, total };
}

// the home page: the newest visible open items of one type. `photosFirst` puts those with a picture ahead.
async function findRecentOpen(type, limit, { photosFirst = false } = {}) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM items WHERE type = ? AND status = 'open' AND is_hidden = FALSE
     ORDER BY ${photosFirst ? 'photo_path IS NULL, ' : ''}created_at DESC, id DESC LIMIT ?`,
    [type, limit],
  );
  return rows;
}

// everything the user reported, hidden items too
async function findByOwner(userId) {
  const [rows] = await pool.execute(
    `SELECT ${COLUMNS} FROM items WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

// the status guard in the WHERE is the transition rule: only a claimed item can be returned; null ownerId = admin
async function markReturned(id, ownerId) {
  const [result] = await pool.execute(
    `UPDATE items SET status = 'returned', returned_at = NOW()
     WHERE id = ? AND status = 'claimed' AND (? IS NULL OR user_id = ?)`,
    [id, ownerId, ownerId],
  );
  return result.affectedRows === 1;
}

// open, visible items of the other type from another student, close enough in date to pair; only a prefilter,
// the match service scores them. Category is not filtered: 60 points are possible without it.
async function findMatchCandidates(item) {
  const oppositeType = item.type === 'lost' ? 'found' : 'lost';
  // a found item may be a day older than the lost report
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

// admin list: includes hidden items, filters optional, column names ours and values the user's
//   visibility: 'visible', 'hidden' or 'flagged' (pending report); '' = all
async function searchForAdmin(filters, { limit, offset = 0 }) {
  const conditions = ['1 = 1'];
  const params = [];
  if (filters.q) {
    conditions.push('(items.title LIKE ? OR items.description LIKE ?)');
    params.push(likePattern(filters.q), likePattern(filters.q));
  }
  if (filters.id) { conditions.push('items.id = ?'); params.push(filters.id); }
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
  // query(), not execute(): prepared LIMIT ? misbehaves on some servers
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

// The admin writes below take `db` (pool or transaction connection). The WHERE names the state the row must
// be in, so a double click or two admins change it once; the second gets false and no log entry.
async function setHidden(id, hidden, db = pool) {
  const [result] = await db.execute(
    'UPDATE items SET is_hidden = ? WHERE id = ? AND is_hidden = ?',
    [hidden, id, !hidden],
  );
  return result.affectedRows === 1;
}

// any status to any other (admin override); returned_at follows. Returns the old status, or null if missing or unchanged
async function setStatus(id, status, db = pool) {
  const [rows] = await db.execute('SELECT status FROM items WHERE id = ? FOR UPDATE', [id]);
  if (rows.length === 0 || rows[0].status === status) return null;
  await db.execute(
    "UPDATE items SET status = ?, returned_at = IF(? = 'returned', NOW(), NULL) WHERE id = ?",
    [status, status, id],
  );
  return rows[0].status;
}

// no owner or status check: the admin's delete. Claims, reports and notifications go via foreign keys; files are the caller's job
async function removeAny(id, db = pool) {
  const [result] = await db.execute('DELETE FROM items WHERE id = ?', [id]);
  return result.affectedRows === 1;
}

// every item photo in use, for the orphan file list
async function findAllPhotoPaths() {
  const [rows] = await pool.query('SELECT photo_path FROM items WHERE photo_path IS NOT NULL');
  return rows.map((row) => row.photo_path);
}

module.exports = {
  findAllPhotoPaths, create, findById, update, remove, search, findRecentOpen, findByOwner, markReturned, findMatchCandidates,
  searchForAdmin, setHidden, setStatus, removeAny,
};
