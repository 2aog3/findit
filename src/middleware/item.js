const itemModel = require('../models/item.model');
const { can } = require('../config/permissions');
const { validate } = require('./validate');
const { idParams } = require('../validators/schema');

const notFoundError = () => Object.assign(new Error('Item not found'), { status: 404 });

function canSee(item, user) {
  return !item.is_hidden || item.user_id === user.id || can(user, 'item:see-hidden');
}

// Puts the item on req.item. A hidden item looks like a missing one.
async function findVisibleItem(req, res, next) {
  const item = await itemModel.findById(req.valid.params.id);
  if (!item || !canSee(item, req.user)) return next(notFoundError());
  req.item = item;
  return next();
}

// The id in the address is checked first (a bad one is a 404), then the item is loaded.
const loadItem = [validate({ params: idParams }), findVisibleItem];

function requireOwner(req, res, next) {
  if (req.item.user_id !== req.user.id) {
    return next(Object.assign(new Error('Not your item'), { status: 403 }));
  }
  return next();
}

// The finder, or an admin, may mark a claimed item as returned.
function requireOwnerOrAdmin(req, res, next) {
  if (req.item.user_id !== req.user.id && !can(req.user, 'item:return-any')) {
    return next(Object.assign(new Error('Not your item'), { status: 403 }));
  }
  return next();
}

// Once a claim is approved, the item can no longer be edited or deleted.
function requireOpen(req, res, next) {
  if (req.item.status !== 'open') {
    req.flash({ errors: ['Only open items can be changed or deleted.'] });
    return res.redirect(`/items/${req.item.id}`);
  }
  return next();
}

module.exports = { loadItem, requireOwner, requireOwnerOrAdmin, requireOpen, canSee, notFoundError };
