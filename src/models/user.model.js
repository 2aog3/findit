const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');
const { likePattern } = require('./like-pattern');

async function findByEmail(email) {
  const [rows] = await pool.execute(
    `SELECT id, first_name, last_name, ${fullNameSql('users')} AS name, email, password_hash, role, is_active
     FROM users WHERE email = ?`,
    [email],
  );
  return rows[0] || null;
}

// Leaves out password_hash: this row is attached to every logged-in request.
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT id, first_name, last_name, ${fullNameSql('users')} AS name, email, role, is_active
     FROM users WHERE id = ?`,
    [id],
  );
  return rows[0] || null;
}

// There is no role parameter on purpose: the column default makes a student.
async function create({
  first_name: firstName, last_name: lastName, email, passwordHash,
}) {
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)',
    [firstName, lastName, email, passwordHash],
  );
  return result.insertId;
}

// Kept out of findById, which is attached to every request: a phone number is only read
// where it is needed (the profile page, and a claim once it is approved).
async function findPhone(id) {
  const [rows] = await pool.execute('SELECT phone FROM users WHERE id = ?', [id]);
  return rows[0]?.phone || null;
}

// phone is an E.164 string, or null to remove the number.
async function updatePhone(id, phone) {
  await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [phone, id]);
}

async function updateName(id, firstName, lastName) {
  await pool.execute('UPDATE users SET first_name = ?, last_name = ? WHERE id = ?', [firstName, lastName, id]);
}

// Admin list: every account, newest first. `filters.status` is 'active', 'disabled' or ''.
// The email is shown to admins only, and the password hash is never selected.
async function searchForAdmin(filters, { limit, offset = 0 }) {
  const conditions = ['1 = 1'];
  const params = [];
  if (filters.q) {
    conditions.push(`(${fullNameSql('users')} LIKE ? OR users.email LIKE ?)`);
    params.push(likePattern(filters.q), likePattern(filters.q));
  }
  if (filters.status === 'active') conditions.push('users.is_active = TRUE');
  if (filters.status === 'disabled') conditions.push('users.is_active = FALSE');
  const where = conditions.join(' AND ');

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM users WHERE ${where}`, params);
  // query(), not execute(): prepared statements handle LIMIT ? badly on some servers.
  const [users] = await pool.query(
    `SELECT users.id, ${fullNameSql('users')} AS name, users.email, users.role, users.is_active,
            users.created_at, (SELECT COUNT(*) FROM items WHERE items.user_id = users.id) AS item_count
     FROM users WHERE ${where}
     ORDER BY users.created_at DESC, users.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { users, total };
}

// Only a student can be switched, and the WHERE clause says so, so it holds even if a request
// skips the service's checks: an admin account is never disabled here, and the row must be
// in the opposite state (so a second click changes nothing and is not logged twice).
// `db` is the pool, or a transaction's connection.
async function setActive(id, active, db = pool) {
  const [result] = await db.execute(
    "UPDATE users SET is_active = ? WHERE id = ? AND role = 'student' AND is_active = ?",
    [active, id, !active],
  );
  return result.affectedRows === 1;
}

module.exports = {
  findByEmail, findById, create, findPhone, updatePhone, updateName, searchForAdmin, setActive,
};
