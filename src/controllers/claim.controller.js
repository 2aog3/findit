const { can } = require('../config/permissions');
const claimModel = require('../models/claim.model');
const itemModel = require('../models/item.model');
const { validateClaim, NOT_YOUR_LOST_ITEM } = require('../validators/claim.validator');
const { cleanPhoto, photoError, savePhoto, removePhoto } = require('../services/photo.service');
const { UPLOAD_DIR } = require('../config/multer');
const { canSee, notFoundError } = require('../middleware/item');
const notifications = require('../services/notification.service');

async function create(req, res) {
  const { item } = req;
  const back = `/items/${item.id}`;

  if (item.user_id === req.user.id) {
    req.flash({ errors: ['You cannot claim your own item.'] });
    return res.redirect(back);
  }

  const { values, errors } = validateClaim(req.body);
  const lostItemId = errors.length === 0 && values.lost_item_id ? Number(values.lost_item_id) : null;
  if (lostItemId && !(await itemModel.findOpenLostByOwner(req.user.id)).some((lost) => lost.id === lostItemId)) {
    errors.push(NOT_YOUR_LOST_ITEM);
  }
  let photo = null;
  if (req.uploadError) errors.push(req.uploadError);
  else if (req.file) {
    photo = await cleanPhoto(req.file.buffer);
    if (!photo) errors.push(await photoError(req.file.buffer));
  }
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(back);
  }

  // save only after all checks pass. No thumbnail: a proof photo is only shown full size.
  const photoPath = photo ? await savePhoto({ ...photo, thumb: null }) : null;
  let created = false;
  try {
    created = await claimModel.create(item.id, req.user.id, values.proof, photoPath, lostItemId);
  } catch (error) {
    await removePhoto(photoPath);
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    req.flash({ errors: ['You have already claimed this item.'] });
    return res.redirect(back);
  }
  if (!created) await removePhoto(photoPath);
  else await notifications.notifyNewClaim(item, req.user.name);

  req.flash(created
    ? { success: 'Your claim was sent to the finder.' }
    : { errors: ['This item can no longer be claimed.'] });
  return res.redirect(back);
}

async function approve(req, res) {
  const approved = await claimModel.approve(req.claim.id, req.user.id);
  if (approved) {
    const item = { id: req.claim.item_id, title: req.claim.item_title };
    await notifications.notifyClaimApproved(item, approved.claimantId);
    await notifications.notifyClaimRejected(item, approved.rejectedClaimantIds);
  }
  req.flash(approved
    ? { success: 'Claim approved. The other pending claims were rejected.' }
    : { errors: ['This claim can no longer be approved.'] });
  return res.redirect(`/items/${req.claim.item_id}`);
}

async function reject(req, res) {
  const rejected = await claimModel.reject(req.claim.id, req.user.id);
  if (rejected) {
    await notifications.notifyClaimRejected(
      { id: req.claim.item_id, title: req.claim.item_title },
      [req.claim.claimant_id],
    );
  }
  req.flash(rejected
    ? { success: 'Claim rejected.' }
    : { errors: ['This claim can no longer be rejected.'] });
  return res.redirect(`/items/${req.claim.item_id}`);
}

// claimant, finder and admins only; anyone else gets a 404
async function sendProofPhoto(req, res, next) {
  const claim = req.user ? await claimModel.findById(req.valid.params.id) : null;
  const allowed = claim && claim.proof_photo_path && (
    [claim.claimant_id, claim.finder_id].includes(req.user.id) || can(req.user, 'claim:view-any-proof')
  ) && canSee({ is_hidden: claim.item_is_hidden, user_id: claim.finder_id }, req.user);
  if (!allowed) return next(notFoundError());

  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  return res.sendFile(claim.proof_photo_path, { root: UPLOAD_DIR, cacheControl: false }, (error) => {
    if (error && !res.headersSent) next(notFoundError());
  });
}

module.exports = {
  create, approve, reject, sendProofPhoto,
};
