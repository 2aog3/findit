const pool = require('../config/db');
const accountModel = require('../models/account.model');
const { removePhoto } = require('./photo.service');

// Removes a student's account and everything in it. Without `confirm` it only counts, and changes nothing.
// Admin accounts are refused. Returns { ok, message, counts?, files? }.
async function deleteAccount(email, { confirm = false } = {}) {
  const db = await pool.getConnection();
  let files;
  let counts;
  try {
    await db.beginTransaction();
    const user = await accountModel.findByEmail(email, db);
    if (!user || user.role !== 'student') {
      await db.rollback();
      return { ok: false, message: user ? 'Admin accounts cannot be deleted here.' : 'No account has that email.' };
    }
    files = await accountModel.findFiles(user.id, db);
    counts = await accountModel.counts(user.id, db);
    if (!confirm) {
      await db.rollback();
      return { ok: true, message: `Nothing deleted yet: ${user.email}`, counts, files: files.length };
    }
    await accountModel.remove(user, db);
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
  // after the commit: a failed delete must not leave rows pointing at missing files
  await Promise.all(files.map(removePhoto));
  return { ok: true, message: `Deleted ${email}`, counts, files: files.length };
}

module.exports = { deleteAccount };
