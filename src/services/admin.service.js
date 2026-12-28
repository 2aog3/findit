// Everything an admin can change. Each function makes the change and writes its admin_actions row in ONE
// transaction, so there is never one without the other. No req or res here.
//
// Returns { ok, message }: the controller just flashes it. A refusal (disable yourself, already hidden)
// is a normal result, not an exception.
const pool = require('../config/db');
const userModel = require('../models/user.model');
const itemModel = require('../models/item.model');
const claimModel = require('../models/claim.model');
const reportModel = require('../models/report.model');
const adminLog = require('../models/admin-log.model');
const { removePhoto } = require('./photo.service');
const { clip } = require('./notification.service');
const { ACTIONS } = require('../config/admin');
const securityLog = require('./security-log.service');

const { EVENTS } = securityLog;
const { STATUSES } = require('../config/lists');

const ok = (message) => ({ ok: true, message });
const refuse = (message) => ({ ok: false, message });

// titles and names are user text, cut to keep a summary under 255 characters
const quote = (title) => `"${clip(title, 80)}"`;

// commit if `work` returns, roll back if it throws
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

// false disables, true enables; students only, never yourself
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
  await securityLog.record(active ? EVENTS.adminEnabledUser : EVENTS.adminDisabledUser, { userId: admin.id, detail: `account #${userId}` });
  return ok(active ? 'Account enabled.' : 'Account disabled. They are logged out and cannot log in.');
}

// For a student who lost both the phone and the recovery codes: afterwards the password alone logs in.
// `confirmed` is the tick box on the form. Students only, never an admin account.
async function resetTwoFactor(admin, userId, confirmed) {
  const user = await userModel.findById(userId);
  if (!user) return refuse('That account does not exist.');
  if (user.role !== 'student') return refuse('Two-factor login of an admin account cannot be reset here.');
  if (!confirmed) return refuse('Tick the box to confirm the reset.');

  const changed = await inTransaction(async (db) => {
    if (!(await userModel.resetTotpForStudent(userId, db))) return false;
    await adminLog.record({
      adminId: admin.id,
      action: ACTIONS.resetTwoFactor,
      targetType: 'user',
      targetId: userId,
      summary: `Reset two-factor login of ${clip(user.name, 60)} (${clip(user.email, 80)})`,
    }, db);
    return true;
  });
  if (!changed) return refuse('That account does not have two-factor login on.');
  await securityLog.record(EVENTS.adminResetTwoFactor, { userId: admin.id, detail: `account #${userId}` });
  return ok('Two-factor login was reset. They are logged out and can log in with their password.');
}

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

// Any status to any other. Back to "open" also rejects the approved claim, or a second one could be approved.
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

// Deletes the item (claims, reports and notifications go with it via foreign keys), then its files. The file
// names are read first because those rows are gone after the delete. A file that fails to delete is logged only.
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
  await securityLog.record(EVENTS.adminDeletedItem, { userId: admin.id, detail: `item #${itemId}` });
  return ok('Item deleted, with its claims and photos.');
}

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
      summary: report.kind === 'handover'
        ? `Marked handover problem #${reportId} on ${quote(report.item_title)} as handled`
        : `Dismissed report #${reportId} on ${quote(report.item_title)}`,
    }, db);
    return true;
  });
  if (!changed) return refuse('That report was already reviewed.');
  return ok(report.kind === 'handover' ? 'Marked as handled. The item stays as it is.' : 'Report dismissed. The item stays as it is.');
}

// "take action" hides the item and closes every other pending report on it
async function actionReport(admin, reportId) {
  const report = await reportModel.findForAdmin(reportId);
  if (!report) return refuse('That report does not exist.');
  // hiding would cut the claimant off from the finder's contact details
  if (report.kind === 'handover') return refuse('A handover problem cannot hide the item. Manage the item instead.');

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
  setUserActive, resetTwoFactor, setItemHidden, setItemStatus, deleteItem, dismissReport, actionReport,
};
