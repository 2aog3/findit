const itemModel = require('../models/item.model');
const { cleanPhoto, savePhoto, removePhoto } = require('../services/photo.service');
const { validateItem, parseSearch, today } = require('../validators/item.validator');
const { UPLOAD_DIR } = require('../config/multer');
const { TYPES } = require('../config/lists');
const { canSee, notFoundError } = require('../middleware/item');

const PER_PAGE = 12;

// Form errors, including the ones about the photo, and the photo ready to save.
async function checkForm(req) {
  const { values, errors } = validateItem(req.body);
  let photo = null;
  if (req.uploadError) errors.push(req.uploadError);
  else if (req.file) {
    photo = await cleanPhoto(req.file.buffer);
    if (!photo) errors.push('The photo must be a JPEG, PNG or WebP image.');
  }
  return { values, errors, photo };
}

async function showSearch(req, res) {
  const filters = parseSearch(req.query);
  const { items, total } = await itemModel.search(filters, {
    limit: PER_PAGE,
    offset: (filters.page - 1) * PER_PAGE,
  });

  // The address of another page of the same search.
  const pageUrl = (page) => `/items?${new URLSearchParams({ ...filters, page })}`;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  res.render('items/index', { title: 'Browse items', filters, items, total, pages, pageUrl });
}

async function showMine(req, res) {
  const items = await itemModel.findByOwner(req.user.id);
  res.render('items/mine', { title: 'My items', items });
}

function showNew(req, res) {
  const type = TYPES.includes(req.query.type) ? req.query.type : 'lost';
  res.render('items/form', {
    title: `Report a ${type} item`,
    type,
    item: null,
    values: res.locals.flash?.old || {},
    today: today(),
  });
}

async function create(req, res) {
  const type = TYPES.includes(req.body.type) ? req.body.type : null;
  if (!type) throw Object.assign(new Error('Unknown item type'), { status: 400 });

  const { values, errors, photo } = await checkForm(req);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(`/items/new?type=${type}`);
  }

  const photoPath = photo ? await savePhoto(photo) : null;
  let id;
  try {
    id = await itemModel.create({ ...values, type, userId: req.user.id, photoPath });
  } catch (error) {
    await removePhoto(photoPath);
    throw error;
  }

  req.flash({ success: `Your ${type} item was reported.` });
  return res.redirect(`/items/${id}`);
}

function show(req, res) {
  res.render('items/show', {
    title: req.item.title,
    item: req.item,
    isOwner: req.item.user_id === req.user.id,
  });
}

function showEdit(req, res) {
  res.render('items/form', {
    title: 'Edit item',
    type: req.item.type,
    item: req.item,
    // After a failed save, show what was typed rather than what is stored.
    values: res.locals.flash?.old || req.item,
    today: today(),
  });
}

async function update(req, res) {
  const { item } = req;
  const { values, errors, photo } = await checkForm(req);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(`/items/${item.id}/edit`);
  }

  const newPhoto = photo ? await savePhoto(photo) : null;
  let photoPath = item.photo_path;
  if (newPhoto) photoPath = newPhoto;
  else if (req.body.remove_photo) photoPath = null;

  let saved = false;
  try {
    saved = await itemModel.update(item.id, req.user.id, { ...values, photoPath });
  } finally {
    // Whichever file the database no longer points to is deleted.
    if (!saved) await removePhoto(newPhoto);
    else if (photoPath !== item.photo_path) await removePhoto(item.photo_path);
  }

  req.flash(saved
    ? { success: 'Changes saved.' }
    : { errors: ['This item can no longer be changed.'] });
  return res.redirect(`/items/${item.id}`);
}

async function remove(req, res) {
  const deleted = await itemModel.remove(req.item.id, req.user.id);
  if (!deleted) {
    req.flash({ errors: ['This item can no longer be deleted.'] });
    return res.redirect(`/items/${req.item.id}`);
  }
  await removePhoto(req.item.photo_path);
  req.flash({ success: 'Item deleted.' });
  return res.redirect('/items/mine');
}

// Photos are sent through here, not as public files, so that they follow the
// same visibility rules as their item.
async function sendPhoto(req, res, next) {
  const { id } = req.params;
  const item = req.user && /^[1-9]\d{0,8}$/.test(id) ? await itemModel.findById(Number(id)) : null;
  if (!item || !item.photo_path || !canSee(item, req.user)) return next(notFoundError());

  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  return res.sendFile(item.photo_path, { root: UPLOAD_DIR, cacheControl: false }, (error) => {
    if (error && !res.headersSent) next(notFoundError());
  });
}

module.exports = {
  showSearch, showMine, showNew, create, show, showEdit, update, remove, sendPhoto,
};
