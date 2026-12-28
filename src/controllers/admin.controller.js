// Admin pages: read the request, call the models (lists) or admin.service (changes), render or redirect.
const userModel = require('../models/user.model');
const itemModel = require('../models/item.model');
const reportModel = require('../models/report.model');
const statsModel = require('../models/stats.model');
const adminLog = require('../models/admin-log.model');
const securityEvents = require('../models/security-event.model');
const { LABELS } = require('../services/security-log.service');
const admin = require('../services/admin.service');
const {
  safeBack, statusBody,
} = require('../validators/admin.validator');
const { PER_PAGE, RECENT_ACTIONS } = require('../config/admin');
const { STATUSES, CATEGORIES, TYPES } = require('../config/lists');

// link to another page of the same list, keeping the filters
function pageUrlFor(base, filters) {
  return (page) => {
    const params = new URLSearchParams(Object.entries({ ...filters, page }).filter(([, value]) => value));
    return `${base}?${params}`;
  };
}

// where the admin was, to return to after a POST (page 1 is left out)
function currentList(base, filters) {
  const kept = Object.entries(filters).filter(([name, value]) => value && !(name === 'page' && value === 1));
  const query = new URLSearchParams(kept).toString();
  return query ? `${base}?${query}` : base;
}

// Runs one service call for the id in the address, flashes its message, goes back to the list.
// `change` gets (admin, id) and returns { ok, message }.
async function act(req, res, fallback, change) {
  const result = await change(req.user, req.valid.params.id);
  req.flash(result.ok ? { success: result.message } : { errors: [result.message] });
  return res.redirect(safeBack(req.body.back, fallback));
}

async function dashboard(req, res) {
  const [counts, recent] = await Promise.all([
    statsModel.dashboardCounts(),
    adminLog.findRecent(RECENT_ACTIONS),
  ]);
  res.render('admin/dashboard', { title: 'Admin', counts, recent });
}

async function showUsers(req, res) {
  const filters = req.valid.query;
  const { users, total } = await userModel.searchForAdmin(filters, {
    limit: PER_PAGE, offset: (filters.page - 1) * PER_PAGE,
  });
  res.render('admin/users', {
    title: 'Manage users',
    filters,
    users,
    total,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    pageUrl: pageUrlFor('/admin/users', filters),
    back: currentList('/admin/users', filters),
  });
}

const disableUser = (req, res) => act(req, res, '/admin/users', (adminUser, id) => admin.setUserActive(adminUser, id, false));
const enableUser = (req, res) => act(req, res, '/admin/users', (adminUser, id) => admin.setUserActive(adminUser, id, true));

const resetTwoFactor = (req, res) => act(req, res, '/admin/users', (adminUser, id) => admin.resetTwoFactor(adminUser, id, req.body.confirm === '1'));

async function showItems(req, res) {
  const filters = req.valid.query;
  const { items, total } = await itemModel.searchForAdmin(filters, {
    limit: PER_PAGE, offset: (filters.page - 1) * PER_PAGE,
  });
  res.render('admin/items', {
    title: 'Manage items',
    filters,
    items,
    total,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    pageUrl: pageUrlFor('/admin/items', filters),
    back: currentList('/admin/items', filters),
    types: TYPES,
    statuses: STATUSES,
    categories: CATEGORIES,
  });
}

const hideItem = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.setItemHidden(adminUser, id, true));
const unhideItem = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.setItemHidden(adminUser, id, false));
const changeStatus = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.setItemStatus(adminUser, id, statusBody.parse(req.body).status));
const deleteItem = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.deleteItem(adminUser, id));

async function showReports(req, res) {
  const filters = req.valid.query;
  const { reports, total } = await reportModel.searchForAdmin(filters.status === 'all' ? '' : filters.status, {
    limit: PER_PAGE, offset: (filters.page - 1) * PER_PAGE,
  });
  res.render('admin/reports', {
    title: 'Reports',
    filters,
    reports,
    total,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    pageUrl: pageUrlFor('/admin/reports', filters),
    back: currentList('/admin/reports', filters),
  });
}

const dismissReport = (req, res) => act(req, res, '/admin/reports', (adminUser, id) => admin.dismissReport(adminUser, id));
const actionReport = (req, res) => act(req, res, '/admin/reports', (adminUser, id) => admin.actionReport(adminUser, id));

// ----------------------------------------------------------------- security log

async function showSecurity(req, res) {
  const { page } = req.valid.query;
  const { events, total } = await securityEvents.findPage({ limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
  res.render('admin/security', {
    title: 'Security log',
    events,
    labels: LABELS,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / PER_PAGE)),
    pageUrl: (number) => `/admin/security?page=${number}`,
  });
}

module.exports = {
  showSecurity,
  dashboard, showUsers, disableUser, enableUser, resetTwoFactor, showItems, hideItem, unhideItem, changeStatus,
  deleteItem, showReports, dismissReport, actionReport,
};
