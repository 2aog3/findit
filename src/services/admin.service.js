// Everything an admin can change. Each function does the change and writes its admin_actions
// entry in ONE transaction, so there is never a change without its log line, or a log line for a
// change that was rolled back. No req or res in here.
//
// Every function returns { ok: true, message } or { ok: false, message }: the controller only
// flashes the message. A "refusal" (you cannot disable yourself, the item is already hidden) is
// a normal result, not an exception.
const pool = require('../config/db');
const userModel = require('../models/user.model');
const itemModel = require('../models/item.model');
const claimModel = require('../models/claim.model');
const reportModel = require('../models/report.model');
const adminLog = require('../models/admin-log.model');
const { removePhoto } = require('./photo.service');
const { clip } = require('./notification.service');
const { ACTIONS } = require('../config/admin');
const { STATUSES } = require('../config/lists');

const ok = (message) => ({ ok: true, message });
const refuse = (message) => ({ ok: false, message });

// Titles and names are typed by users, so they are cut to keep a summary under 255 characters.
const quote = (title) => `"${clip(title, 80)}"`;

// Runs `work(connection)` in a transaction: commit if it returns, roll back if it throws.
async function inTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// ----------------------------------------------------------------- users

// `active` false disables, true enables. Students only, and never yourself.
async function setUserActive(admin, userId, active) {
  const user = await userModel.findById(userId);
  if (!user) return refuse('That account does not exist.');
  if (user.id === admin.id) return refuse('You cannot disable your own account.');
  if (user.role !== 'student') return refuse('Admin accounts cannot be disabled or enabled here.');

  const changed = await inTransaction(async (db) => {
    if (!(await userModel.setActive(userId, active, db))) return false;
    await adminLog.record({
      adminId: admin.id,
      action: active ? ACTIONS.enableUser : ACTIONS.disableUser,
      targetType: 'user',
      targetId: userId,
      summary: `${active ? 'Enabled' : 'Disabled'} the account of ${clip(user.name, 60)} (${clip(user.email, 80)})`,
    }, db);
    return true;
  });
  if (!changed) return refuse(`That account is already ${active ? 'active' : 'disabled'}.`);
  return ok(active ? 'Account enabled.' : 'Account disabled. They are logged out and cannot log in.');
}

// ----------------------------------------------------------------- items

async function setItemHidden(admin, itemId, hidden) {
  const item = await itemModel.findById(itemId);
  if (!item) return refuse('That item does not exist.');

  const changed = await inTransaction(async (db) => {
    if (!(await itemModel.setHidden(itemId, hidden, db))) return false;
    await adminLog.record({
      adminId: admin.id,
      action: hidden ? ACTIONS.hideItem : ACTIONS.unhideItem,
      targetType: 'item',
      targetId: itemId,
      summary: `${hidden ? 'Hid' : 'Unhid'} item ${quote(item.title)}`,
    }, db);
    return true;
  });
  if (!changed) return refuse(`That item is already ${hidden ? 'hidden' : 'visible'}.`);
  return ok(hidden ? 'Item hidden. Only its owner and admins can see it now.' : 'Item is visible again.');
}

// Any status to any other. Going back to "open" also rejects the approved claim: otherwise the
// item would be open again with an approved claim on it, and a second claim could be approved.
async function setItemStatus(admin, itemId, status) {
  if (!STATUSES.includes(status)) return refuse('Choose open, claimed or returned.');
  const item = await itemModel.findById(itemId);
  if (!item) return refuse('That item does not exist.');

  const result = await inTransaction(async (db) => {
    const before = await itemModel.setStatus(itemId, status, db);
    if (before === null) return null;
    const rejected = status === 'open' ? await claimModel.rejectApprovedForItem(itemId, db) : 0;
    await adminLog.record({
      adminId: admin.id,
      action: ACTIONS.setStatus,
      targetType: 'item',
      targetId: itemId,
      summary: `Changed ${quote(item.title)} from ${before} to ${status}`
        + (rejected > 0 ? ' and rejected its approved claim' : ''),
    }, db);
    return { rejected };
  });
  if (result === null) return refuse(`That item is already ${status}.`);
  return ok(result.rejected > 0
    ? `Status set to ${status}. The approved claim was rejected.`
    : `Status set to ${status}.`);
}

// Deletes the item, its claims, reports and notifications (foreign keys), then its files: the
// item photo and every claim's proof photo. The file names are read first, because the rows
// that hold them are gone after the delete. A file that cannot be removed is logged by
// removePhoto and does not undo the delete.
async function deleteItem(admin, itemId) {
  const item = await itemModel.findById(itemId);
  if (!item) return refuse('That item does not exist.');
  const proofPhotos = await claimModel.findPhotoPathsByItem(itemId);

  const deleted = await inTransaction(async (db) => {
    if (!(await itemModel.removeAny(itemId, db))) return false;
    await adminLog.record({
      adminId: admin.id,
      action: ACTIONS.deleteItem,
      targetType: 'item',
      targetId: itemId,
      summary: `Deleted item ${quote(item.title)} by ${clip(item.reporter_name, 60)}`,
    }, db);
    return true;
  });
  if (!deleted) return refuse('That item no longer exists.');

  await removePhoto(item.photo_path);
  await Promise.all(proofPhotos.map(removePhoto));
  return ok('Item deleted, with its claims and photos.');
}

// ----------------------------------------------------------------- reports

async function dismissReport(admin, reportId) {
  const report = await reportModel.findForAdmin(reportId);
  if (!report) return refuse('That report does not exist.');

  const changed = await inTransaction(async (db) => {
    if (!(await reportModel.decide(reportId, 'dismissed', db))) return false;
    await adminLog.record({
      adminId: admin.id,
      action: ACTIONS.dismissReport,
      targetType: 'report',
      targetId: reportId,
      summary: `Dismissed report #${reportId} on ${quote(report.item_title)}`,
    }, db);
    return true;
  });
  return changed ? ok('Report dismissed. The item stays as it is.') : refuse('That report was already reviewed.');
}

// "Take action" means hiding the item. Every other pending report on it is closed with this one.
async function actionReport(admin, reportId) {
  const report = await reportModel.findForAdmin(reportId);
  if (!report) return refuse('That report does not exist.');

  const changed = await inTransaction(async (db) => {
    if (!(await reportModel.decide(reportId, 'actioned', db))) return false;
    await itemModel.setHidden(report.item_id, true, db);
    const others = await reportModel.actionPendingForItem(report.item_id, db);
    await adminLog.record({
      adminId: admin.id,
      action: ACTIONS.actionReport,
      targetType: 'report',
      targetId: reportId,
      summary: `Hid ${quote(report.item_title)} after report #${reportId}`
        + (others > 0 ? ` (${others} other report${others === 1 ? '' : 's'} closed with it)` : ''),
    }, db);
    return true;
  });
  return changed ? ok('Item hidden and the report closed.') : refuse('That report was already reviewed.');
}

module.exports = {
  setUserActive, setItemHidden, setItemStatus, deleteItem, dismissReport, actionReport,
};
