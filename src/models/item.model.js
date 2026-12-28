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

// the reporter's name only, never their email
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT items.*, ${fullNameSql('users')} AS reporter_name
     FROM items JOIN users ON users.id = items.user_id
     WHERE items.id = ?`,
    [id],
  );
  return rows[0] || null;
}

// the WHERE repeats the rules, so a status change between check and write can't slip through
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

// safe to build into SQL: column names are ours, only values come from the user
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

async function findRecentOpen(type, limit, { photosFirst = false } = {}) {
  const [rows] = await pool.query(
    `SELECT ${COLUMNS} FROM items WHERE type = ? AND status = 'open' AND is_hidden = FALSE
     ORDER BY ${photosFirst ? 'photo_path IS NULL, ' : ''}created_at DESC, id DESC LIMIT ?`,
    [type, limit],
  );
  return rows;
}

async function findByOwner(userId) {
  const [rows] = await pool.execute(
    `SELECT ${COLUMNS} FROM items WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

// the WHERE is the transition rule; null ownerId means admin.
// One transaction, so a handed-over item never leaves its owner's lost report open.
async function markReturned(id, ownerId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.execute(
      `UPDATE items SET status = 'returned', returned_at = NOW()
       WHERE id = ? AND status = 'claimed' AND (? IS NULL OR user_id = ?)`,
      [id, ownerId, ownerId],
    );
    if (result.affectedRows === 1) {
      await connection.execute(
        `UPDATE items AS lost
         JOIN claims ON claims.lost_item_id = lost.id AND claims.claimant_id = lost.user_id
         SET lost.status = 'returned', lost.returned_at = NOW()
         WHERE claims.item_id = ? AND claims.status = 'approved' AND lost.type = 'lost' AND lost.status = 'open'`,
        [id],
      );
    }
    await connection.commit();
    return result.affectedRows === 1;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// "I got it back": only your own lost report, only while open
async function markRecovered(id, ownerId) {
  const [result] = await pool.execute(
    `UPDATE items SET status = 'returned', returned_at = NOW()
     WHERE id = ? AND user_id = ? AND type = 'lost' AND status = 'open'`,
    [id, ownerId],
  );
  return result.affectedRows === 1;
}

async function findOpenLostByOwner(userId) {
  const [rows] = await pool.execute(
    `SELECT id, title, event_date FROM items
     WHERE user_id = ? AND type = 'lost' AND status = 'open' ORDER BY created_at DESC, id DESC`,
    [userId],
  );
  return rows;
}

// only a prefilter. Category isn't filtered because 60 points are reachable without it.
async function findMatchCandidates(item) {
  const oppositeType = item.type === 'lost' ? 'found' : 'lost';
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

// column names are ours; only the values come from the user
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

// the WHERE names the expected state, so a double click or second admin changes and logs nothing
async function setHidden(id, hidden, db = pool) {
  const [result] = await db.execute(
    'UPDATE items SET is_hidden = ? WHERE id = ? AND is_hidden = ?',
    [hidden, id, !hidden],
  );
  return result.affectedRows === 1;
}

// returns the old status, or null if missing or unchanged
async function setStatus(id, status, db = pool) {
  const [rows] = await db.execute('SELECT status FROM items WHERE id = ? FOR UPDATE', [id]);
  if (rows.length === 0 || rows[0].status === status) return null;
  await db.execute(
    "UPDATE items SET status = ?, returned_at = IF(? = 'returned', NOW(), NULL) WHERE id = ?",
    [status, status, id],
  );
  return rows[0].status;
}

// no owner or status check (admin only). The caller must delete the files.
async function removeAny(id, db = pool) {
  const [result] = await db.execute('DELETE FROM items WHERE id = ?', [id]);
  return result.affectedRows === 1;
}

async function findAllPhotoPaths() {
  const [rows] = await pool.query('SELECT photo_path FROM items WHERE photo_path IS NOT NULL');
  return rows.map((row) => row.photo_path);
}

module.exports = {
  findAllPhotoPaths, create, findById, update, remove, search, findRecentOpen, findByOwner, markReturned, markRecovered, findOpenLostByOwner, findMatchCandidates,
  searchForAdmin, setHidden, setStatus, removeAny,
};
