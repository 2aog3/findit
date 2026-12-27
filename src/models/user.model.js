const pool = require('../config/db');
const { fullNameSql } = require('./name-sql');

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

module.exports = {
  findByEmail, findById, create, findPhone, updatePhone, updateName,
};
