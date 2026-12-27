const itemModel = require('../models/item.model');

const notFoundError = () => Object.assign(new Error('Item not found'), { status: 404 });

function canSee(item, user) {
  return !item.is_hidden || item.user_id === user.id || user.role === 'admin';
}

// Puts the item on req.item. A hidden item looks like a missing one.
async function loadItem(req, res, next) {
  const { id } = req.params;
  const item = /^[1-9]\d{0,8}$/.test(id) ? await itemModel.findById(Number(id)) : null;
  if (!item || !canSee(item, req.user)) return next(notFoundError());
  req.item = item;
  return next();
}

function requireOwner(req, res, next) {
  if (req.item.user_id !== req.user.id) {
    return next(Object.assign(new Error('Not your item'), { status: 403 }));
  }
  return next();
}

// The finder, or an admin, may mark a claimed item as returned.
function requireOwnerOrAdmin(req, res, next) {
  if (req.item.user_id !== req.user.id && req.user.role !== 'admin') {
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
