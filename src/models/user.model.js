const pool = require('../config/db');

async function findByEmail(email) {
  const [rows] = await pool.execute(
    'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ?',
    [email],
  );
  return rows[0] || null;
}

// Leaves out password_hash: this row is attached to every logged-in request.
async function findById(id) {
  const [rows] = await pool.execute(
    'SELECT id, name, email, role, is_active FROM users WHERE id = ?',
    [id],
  );
  return rows[0] || null;
}

// There is no role parameter on purpose: the column default makes a student.
async function create({ name, email, passwordHash }) {
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
    [name, email, passwordHash],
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

module.exports = {
  findByEmail, findById, create, findPhone, updatePhone,
};
