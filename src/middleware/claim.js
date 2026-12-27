const claimModel = require('../models/claim.model');
const { validate } = require('./validate');
const { idParams } = require('../validators/schema');

// Puts the claim on req.claim. A missing or malformed id is a 404.
async function findClaim(req, res, next) {
  const claim = await claimModel.findById(req.valid.params.id);
  if (!claim) return next(Object.assign(new Error('Claim not found'), { status: 404 }));
  req.claim = claim;
  return next();
}

const loadClaim = [validate({ params: idParams }), findClaim];

// Only the student who found the item decides its claims. Not even an admin.
function requireFinder(req, res, next) {
  if (req.claim.finder_id !== req.user.id) {
    return next(Object.assign(new Error('Not your item'), { status: 403 }));
  }
  return next();
}

module.exports = { loadClaim, requireFinder };
