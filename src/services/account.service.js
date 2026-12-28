const pool = require('../config/db');
const accountModel = require('../models/account.model');
const { removePhoto } = require('./photo.service');

// without `confirm` it only counts, as a dry run. Admin accounts are refused.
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
  // files after commit, so a rollback never leaves rows pointing at missing files
  await Promise.all(files.map(removePhoto));
  return { ok: true, message: `Deleted ${email}`, counts, files: files.length };
}

module.exports = { deleteAccount };
