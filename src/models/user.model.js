const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');
const { likePattern } = require('./like-pattern');

async function findByEmail(email) {
  const [rows] = await pool.execute(
    `SELECT id, first_name, last_name, ${fullNameSql('users')} AS name, email, password_hash, role, is_active,
            totp_enabled, session_version, (locked_until IS NOT NULL AND locked_until > NOW()) AS is_locked
     FROM users WHERE email = ?`,
    [email],
  );
  return rows[0] || null;
}

// no password_hash: this row rides on every logged-in request
async function findById(id) {
  const [rows] = await pool.execute(
    `SELECT id, first_name, last_name, ${fullNameSql('users')} AS name, email, role, is_active, totp_enabled, session_version
     FROM users WHERE id = ?`,
    [id],
  );
  return rows[0] || null;
}

// no role parameter on purpose: the column default makes a student
async function create({
  first_name: firstName, last_name: lastName, email, passwordHash,
}) {
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)',
    [firstName, lastName, email, passwordHash],
  );
  return result.insertId;
}

// not in findById (on every request): a phone is read only where needed (profile, an approved claim)
async function findPhone(id) {
  const [rows] = await pool.execute('SELECT phone FROM users WHERE id = ?', [id]);
  return rows[0]?.phone || null;
}

// phone: E.164 string, or null to remove
async function updatePhone(id, phone) {
  await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [phone, id]);
}

async function updateName(id, firstName, lastName) {
  await pool.execute('UPDATE users SET first_name = ?, last_name = ? WHERE id = ?', [firstName, lastName, id]);
}

// admin list: every account, newest first; shows the email, never the hash. status: active, disabled or ''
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
  // query(), not execute(): prepared LIMIT ? misbehaves on some servers
  const [users] = await pool.query(
    `SELECT users.id, ${fullNameSql('users')} AS name, users.email, users.role, users.is_active, users.totp_enabled,
            users.created_at, (SELECT COUNT(*) FROM items WHERE items.user_id = users.id) AS item_count
     FROM users WHERE ${where}
     ORDER BY users.created_at DESC, users.id DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );
  return { users, total };
}

// Only a student can be switched, and the WHERE says so even if a request skips the service. The row must be
// in the opposite state, so a second click changes nothing and is not logged twice. `db` is the pool or a transaction.
async function setActive(id, active, db = pool) {
  const [result] = await db.execute(
    "UPDATE users SET is_active = ? WHERE id = ? AND role = 'student' AND is_active = ?",
    [active, id, !active],
  );
  return result.affectedRows === 1;
}

// ---- sign-in protection and two-factor (the secret and hash columns are only read here)

// One more failed login. The lock (locked_until) is set when this one reaches `limit`; a lock that
// has run out starts the count again. MySQL and MariaDB both apply the assignments left to right,
// so the second one sees the new failed_logins. Returns true if the account is now locked.
async function registerFailedLogin(id, { limit, minutes }) {
  await pool.execute(
    `UPDATE users SET
       failed_logins = IF(locked_until IS NOT NULL AND locked_until <= NOW(), 1, failed_logins + 1),
       locked_until = IF(failed_logins >= ?, DATE_ADD(NOW(), INTERVAL ? MINUTE), IF(locked_until <= NOW(), NULL, locked_until))
     WHERE id = ?`,
    [limit, minutes, id],
  );
  const [rows] = await pool.execute('SELECT (locked_until IS NOT NULL AND locked_until > NOW()) AS locked FROM users WHERE id = ?', [id]);
  return Boolean(rows[0]?.locked);
}

async function clearFailedLogins(id) {
  await pool.execute('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [id]);
}

async function findPasswordHash(id) {
  const [rows] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [id]);
  return rows[0]?.password_hash || null;
}

// A new password ends every other session: they carry the old session_version. Returns the new one.
async function setPassword(id, passwordHash) {
  await pool.execute('UPDATE users SET password_hash = ?, session_version = session_version + 1, failed_logins = 0, locked_until = NULL WHERE id = ?', [passwordHash, id]);
  const [rows] = await pool.execute('SELECT session_version FROM users WHERE id = ?', [id]);
  return rows[0].session_version;
}

async function bumpSessionVersion(id) {
  await pool.execute('UPDATE users SET session_version = session_version + 1 WHERE id = ?', [id]);
  const [rows] = await pool.execute('SELECT session_version FROM users WHERE id = ?', [id]);
  return rows[0].session_version;
}

async function findTotp(id) {
  const [rows] = await pool.execute('SELECT totp_secret, totp_enabled, totp_last_counter FROM users WHERE id = ?', [id]);
  return rows[0] || null;
}

async function saveTotpCounter(id, counter) {
  // only moves forward, so two requests with the same code cannot both pass
  const [result] = await pool.execute(
    'UPDATE users SET totp_last_counter = ? WHERE id = ? AND (totp_last_counter IS NULL OR totp_last_counter < ?)',
    [counter, id, counter],
  );
  return result.affectedRows === 1;
}

async function enableTotp(id, encryptedSecret, counter, recoveryHashes, db = pool) {
  await db.execute('UPDATE users SET totp_secret = ?, totp_enabled = TRUE, totp_last_counter = ? WHERE id = ?', [encryptedSecret, counter, id]);
  await db.execute('DELETE FROM recovery_codes WHERE user_id = ?', [id]);
  for (const hash of recoveryHashes) {
    await db.execute('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)', [id, hash]);
  }
}

// new codes in place of the old ones, all or nothing
async function replaceRecoveryCodes(id, hashes) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    await db.execute('DELETE FROM recovery_codes WHERE user_id = ?', [id]);
    for (const hash of hashes) {
      await db.execute('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)', [id, hash]);
    }
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

async function disableTotp(id) {
  await pool.execute('UPDATE users SET totp_secret = NULL, totp_enabled = FALSE, totp_last_counter = NULL WHERE id = ?', [id]);
  await pool.execute('DELETE FROM recovery_codes WHERE user_id = ?', [id]);
}

// The admin's reset, for a lost phone and lost codes. The WHERE keeps it to students with two-factor on, even if
// a request skips the service; the new session_version ends their sessions. `db` is a transaction connection.
async function resetTotpForStudent(id, db) {
  const [result] = await db.execute(
    `UPDATE users SET totp_secret = NULL, totp_enabled = FALSE, totp_last_counter = NULL, session_version = session_version + 1
     WHERE id = ? AND role = 'student' AND totp_enabled = TRUE`,
    [id],
  );
  if (result.affectedRows !== 1) return false;
  await db.execute('DELETE FROM recovery_codes WHERE user_id = ?', [id]);
  return true;
}

async function findUnusedRecoveryCodes(id) {
  const [rows] = await pool.execute('SELECT id, code_hash FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [id]);
  return rows;
}

// true only for the one request that really used it
async function useRecoveryCode(codeId) {
  const [result] = await pool.execute('UPDATE recovery_codes SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [codeId]);
  return result.affectedRows === 1;
}

async function countRecoveryCodes(id) {
  const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [id]);
  return rows[0].total;
}

module.exports = {
  replaceRecoveryCodes, resetTotpForStudent, registerFailedLogin, clearFailedLogins, findPasswordHash, setPassword, bumpSessionVersion, findTotp, saveTotpCounter,
  enableTotp, disableTotp, findUnusedRecoveryCodes, useRecoveryCode, countRecoveryCodes,
  findByEmail, findById, create, findPhone, updatePhone, updateName, searchForAdmin, setActive,
};
