const claimModel = require('../models/claim.model');
const { validateClaim } = require('../validators/claim.validator');

// Rules and form mistakes flash a message and go back to the item page.
async function create(req, res) {
  const { item } = req;
  const back = `/items/${item.id}`;

  if (item.user_id === req.user.id) {
    req.flash({ errors: ['You cannot claim your own item.'] });
    return res.redirect(back);
  }

  const { values, errors } = validateClaim(req.body);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(back);
  }

  let created = false;
  try {
    created = await claimModel.create(item.id, req.user.id, values.proof);
  } catch (error) {
    // The unique key (item, claimant) stops a second claim.
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    req.flash({ errors: ['You have already claimed this item.'] });
    return res.redirect(back);
  }

  req.flash(created
    ? { success: 'Your claim was sent to the finder.' }
    : { errors: ['This item can no longer be claimed.'] });
  return res.redirect(back);
}

async function approve(req, res) {
  const approved = await claimModel.approve(req.claim.id, req.user.id);
  req.flash(approved
    ? { success: 'Claim approved. The other pending claims were rejected.' }
    : { errors: ['This claim can no longer be approved.'] });
  return res.redirect(`/items/${req.claim.item_id}`);
}

async function reject(req, res) {
  const rejected = await claimModel.reject(req.claim.id, req.user.id);
  req.flash(rejected
    ? { success: 'Claim rejected.' }
    : { errors: ['This claim can no longer be rejected.'] });
  return res.redirect(`/items/${req.claim.item_id}`);
}

module.exports = { create, approve, reject };
