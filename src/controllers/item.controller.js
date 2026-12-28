const fs = require('fs/promises');
const path = require('path');
const { can } = require('../config/permissions');
const itemModel = require('../models/item.model');
const claimModel = require('../models/claim.model');
const reportModel = require('../models/report.model');
const notifications = require('../services/notification.service');
const { rankMatches } = require('../services/match.service');
const { cleanPhoto, savePhoto, removePhoto, thumbName } = require('../services/photo.service');
const { validateItem, today, createBody, removePhotoBody } = require('../validators/item.validator');
const { UPLOAD_DIR } = require('../config/multer');
const { capitalize, toDisplayDate } = require('../config/view-helpers');
const { canSee, notFoundError } = require('../middleware/item');

const PER_PAGE = 12;

// form errors (photo ones too) and the photo ready to save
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
  const filters = req.valid.query;
  const { items, total } = await itemModel.search(filters, {
    limit: PER_PAGE,
    offset: (filters.page - 1) * PER_PAGE,
  });

  const pageUrl = (page) => `/items?${new URLSearchParams({ ...filters, page })}`;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  // set filters as removable chips; status counts only when it is not "open"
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
      // same search without this filter, back on page 1
      const rest = Object.fromEntries(Object.entries(filters).filter(([key, value]) => key !== name && key !== 'page' && value));
      return { label: labels[name], value: chipValue(name, filters[name]), removeUrl: `/items?${new URLSearchParams(rest)}` };
    });
  // filters inside "More filters", which starts open when one is set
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
  const { type } = req.valid.query;
  res.render('items/form', {
    title: `Report a ${type} item`,
    type,
    item: null,
    values: res.locals.flash?.old || {},
    today: today(),
  });
}

async function create(req, res) {
  const parsed = createBody.safeParse(req.body);
  if (!parsed.success) throw Object.assign(new Error('Unknown item type'), { status: 400 });
  const { type } = parsed.data;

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

  // tell the owners of matching items
  await notifications.notifyMatches(await itemModel.findById(id));

  req.flash({ success: `Your ${type} item was reported.` });
  return res.redirect(`/items/${id}`);
}

// What the page shows depends on the viewer: proof goes to the finder and admins (a claimant sees their own),
// an email only to the finder and approved claimant, after approval.
async function show(req, res) {
  const { item, user } = req;
  const isOwner = item.user_id === user.id;
  const isAdmin = can(user, 'claim:view-any-proof');

  let matches = [];
  let claims = [];
  let myClaim = null;
  let finderContact = null;

  // matches: only for the owner of an open item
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

  // open: anyone but the owner may report it. claimed: only the approved claimant. returned: nobody.
  let reportKind = null;
  if (!isOwner && item.status === 'open') reportKind = 'suspicious';
  // an admin sees the claim list instead of "my claim", so look in both
  else if (item.status === 'claimed' && [myClaim, ...claims].some((c) => c?.claimant_id === user.id && c.status === 'approved')) {
    reportKind = 'handover';
  }
  // an existing report is shown, not offered again
  const myReport = reportKind ? await reportModel.findByReporter(item.id, user.id, reportKind) : null;

  res.render('items/show', {
    // the number keeps two items with the same name apart
    title: `${capitalize(item.type)}: ${item.title} (#${item.id})`,
    item,
    isOwner,
    isAdmin,
    matches,
    claims,
    myClaim,
    finderContact,
    reportKind,
    myReport,
    canClaim: item.type === 'found' && item.status === 'open' && !isOwner && !myClaim,
    canReturn: item.status === 'claimed' && (isOwner || isAdmin),
    values: res.locals.flash?.old || {},
  });
}

// claimed -> returned; the model's WHERE is the transition rule
async function markReturned(req, res) {
  const finderOnly = can(req.user, 'item:return-any') ? null : req.user.id;
  const returned = await itemModel.markReturned(req.item.id, finderOnly);
  req.flash(returned
    ? { success: 'The item is marked as returned.' }
    : { errors: ['Only a claimed item can be marked as returned.'] });
  return res.redirect(`/items/${req.item.id}`);
}

function showEdit(req, res) {
  res.render('items/form', {
    title: `Edit ${req.item.title} (#${req.item.id})`,
    type: req.item.type,
    item: req.item,
    // after a failed save show what was typed, not what is stored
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
  else if (removePhotoBody.parse(req.body).remove_photo) photoPath = null;

  let saved = false;
  try {
    saved = await itemModel.update(item.id, req.user.id, { ...values, photoPath });
  } finally {
    // delete whichever file the database no longer points to
    if (!saved) await removePhoto(newPhoto);
    else if (photoPath !== item.photo_path) await removePhoto(item.photo_path);
  }

  req.flash(saved
    ? { success: 'Changes saved.' }
    : { errors: ['This item can no longer be changed.'] });
  return res.redirect(`/items/${item.id}`);
}

async function remove(req, res) {
  // claims go with the item, so list their proof photos before they are gone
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

// photos go through here, not as static files, so they follow the item's visibility
async function sendPhoto(req, res, next) {
  const item = req.user ? await itemModel.findById(req.valid.params.id) : null;
  if (!item || !item.photo_path || !canSee(item, req.user)) return next(notFoundError());

  res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-cache' });
  // ?size=thumb is the small picture for cards; same checks as above. A photo without one is sent whole.
  let file = item.photo_path;
  if (req.query.size === 'thumb') {
    const thumb = thumbName(item.photo_path);
    if (await fs.access(path.join(UPLOAD_DIR, thumb)).then(() => true, () => false)) file = thumb;
  }
  return res.sendFile(file, { root: UPLOAD_DIR, cacheControl: false }, (error) => {
    if (error && !res.headersSent) next(notFoundError());
  });
}

module.exports = {
  showSearch, showMine, showNew, create, show, showEdit, update, remove, sendPhoto, markReturned,
};
