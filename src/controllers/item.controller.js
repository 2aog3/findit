const itemModel = require('../models/item.model');
const claimModel = require('../models/claim.model');
const reportModel = require('../models/report.model');
const notifications = require('../services/notification.service');
const { rankMatches } = require('../services/match.service');
const { cleanPhoto, savePhoto, removePhoto } = require('../services/photo.service');
const { validateItem, parseSearch, today } = require('../validators/item.validator');
const { UPLOAD_DIR } = require('../config/multer');
const { TYPES } = require('../config/lists');
const { capitalize, toDisplayDate } = require('../config/view-helpers');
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

  // The filters that are set, as removable chips. Status is only a filter when it is not "open".
  const labels = {
    q: 'Keyword', type: 'Type', category: 'Category', color: 'Color', campus: 'Campus', building: 'Building',
    spot: 'Spot', room: 'Room', from: 'From', to: 'To', status: 'Status',
  };
  const chipValue = (name, value) => {
    if (name === 'from' || name === 'to') return toDisplayDate(value);
    return name === 'type' || name === 'status' ? capitalize(value) : value;
  };
  const activeFilters = Object.keys(labels)
    .filter((name) => filters[name] && !(name === 'status' && filters.status === 'open'))
    .map((name) => {
      // The same search without this one filter (and back on page 1).
      const rest = Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== name && key !== 'page' && value));
      return { label: labels[name], value: chipValue(name, filters[name]), removeUrl: `/items?${new URLSearchParams(rest)}` };
    });
  // The filters kept in "More filters", so it can start open when one of them is set.
  const moreSet = ['color', 'campus', 'building', 'spot', 'room'].some((name) => filters[name]) || filters.status !== 'open';

  res.render('items/index', {
    title: 'Browse items', filters, items, total, pages, pageUrl, activeFilters, moreSet,
  });
}

async function showMine(req, res) {
  const items = await itemModel.findByOwner(req.user.id);
  const claims = await claimModel.findAllByClaimant(req.user.id);
  res.render('items/mine', { title: 'My items', items, claims });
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

  // Tell the owners of matching items about this new one.
  await notifications.notifyMatches(await itemModel.findById(id));

  req.flash({ success: `Your ${type} item was reported.` });
  return res.redirect(`/items/${id}`);
}

// What the item page shows depends on who is looking. Proof goes only to the finder and
// admins (and a claimant sees their own); an email goes only to the finder and the
// approved claimant, and only after approval.
async function show(req, res) {
  const { item, user } = req;
  const isOwner = item.user_id === user.id;
  const isAdmin = user.role === 'admin';

  let matches = [];
  let claims = [];
  let myClaim = null;
  let finderContact = null;
  // Anyone but the owner may report an item. A report already made is shown, not offered again.
  const myReport = isOwner ? null : await reportModel.findByReporter(item.id, user.id);

  // Matches are suggestions for the owner of an item that is still open.
  if (isOwner && item.status === 'open') {
    matches = rankMatches(item, await itemModel.findMatchCandidates(item));
  }
  if (item.type === 'found') {
    if (isOwner || isAdmin) claims = await claimModel.findByItem(item.id);
    else {
      myClaim = await claimModel.findByClaimant(item.id, user.id);
      if (myClaim?.status === 'approved') finderContact = await claimModel.findFinderContact(item.id);
    }
  }

  res.render('items/show', {
    title: item.title,
    item,
    isOwner,
    isAdmin,
    matches,
    claims,
    myClaim,
    finderContact,
    canReport: !isOwner,
    myReport,
    canClaim: item.type === 'found' && item.status === 'open' && !isOwner && !myClaim,
    canReturn: item.status === 'claimed' && (isOwner || isAdmin),
    values: res.locals.flash?.old || {},
  });
}

// claimed -> returned. The model's WHERE clause is the transition rule.
async function markReturned(req, res) {
  const finderOnly = req.user.role === 'admin' ? null : req.user.id;
  const returned = await itemModel.markReturned(req.item.id, finderOnly);
  req.flash(returned
    ? { success: 'The item is marked as returned.' }
    : { errors: ['Only a claimed item can be marked as returned.'] });
  return res.redirect(`/items/${req.item.id}`);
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
  // The claims go with the item, so their proof photos are listed before they are gone.
  const claimPhotos = await claimModel.findPhotoPathsByItem(req.item.id);
  const deleted = await itemModel.remove(req.item.id, req.user.id);
  if (!deleted) {
    req.flash({ errors: ['This item can no longer be deleted.'] });
    return res.redirect(`/items/${req.item.id}`);
  }
  await removePhoto(req.item.photo_path);
  await Promise.all(claimPhotos.map(removePhoto));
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
  showSearch, showMine, showNew, create, show, showEdit, update, remove, sendPhoto, markReturned,
};
