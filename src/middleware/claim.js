const claimModel = require('../models/claim.model');

// Puts the claim on req.claim. A missing or malformed id is a 404.
async function loadClaim(req, res, next) {
  const { id } = req.params;
  const claim = /^[1-9]\d{0,8}$/.test(id) ? await claimModel.findById(Number(id)) : null;
  if (!claim) return next(Object.assign(new Error('Claim not found'), { status: 404 }));
  req.claim = claim;
  return next();
}

// Only the student who found the item decides its claims. Not even an admin.
function requireFinder(req, res, next) {
  if (req.claim.finder_id !== req.user.id) {
    return next(Object.assign(new Error('Not your item'), { status: 403 }));
  }
  return next();
}

module.exports = { loadClaim, requireFinder };
