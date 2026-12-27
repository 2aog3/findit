// The admin area. Read the request, call the models (lists) or the admin service (changes),
// then render or redirect. The routes already require an admin and a CSRF token.
const userModel = require('../models/user.model');
const itemModel = require('../models/item.model');
const reportModel = require('../models/report.model');
const statsModel = require('../models/stats.model');
const adminLog = require('../models/admin-log.model');
const admin = require('../services/admin.service');
const {
  parseId, parseUserFilters, parseItemFilters, parseReportFilters, safeBack,
} = require('../validators/admin.validator');
const { PER_PAGE, RECENT_ACTIONS } = require('../config/admin');
const { STATUSES, CATEGORIES, TYPES } = require('../config/lists');

const notFoundError = () => Object.assign(new Error('Not found'), { status: 404 });

// The address of another page of the same list, keeping the filters that are set.
function pageUrlFor(base, filters) {
  return (page) => {
    const params = new URLSearchParams(Object.entries({ ...filters, page }).filter(([, value]) => value));
    return `${base}?${params}`;
  };
}

// The address the admin is on, to come back to after a POST (page 1 is the default, so it is left out).
function currentList(base, filters) {
  const kept = Object.entries(filters).filter(([name, value]) => value && !(name === 'page' && value === 1));
  const query = new URLSearchParams(kept).toString();
  return query ? `${base}?${query}` : base;
}

// Runs one admin service call for the item or user in the address, flashes its message and
// goes back to where the admin was. `change` receives (admin, id) and returns { ok, message }.
async function act(req, res, fallback, change) {
  const id = parseId(req.params.id);
  if (!id) throw notFoundError();
  const result = await change(req.user, id);
  req.flash(result.ok ? { success: result.message } : { errors: [result.message] });
  return res.redirect(safeBack(req.body.back, fallback));
}

// ----------------------------------------------------------------- dashboard

async function dashboard(req, res) {
  const [counts, recent] = await Promise.all([
    statsModel.dashboardCounts(),
    adminLog.findRecent(RECENT_ACTIONS),
  ]);
  res.render('admin/dashboard', { title: 'Admin', counts, recent });
}

// ----------------------------------------------------------------- users

async function showUsers(req, res) {
  const filters = parseUserFilters(req.query);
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

// ----------------------------------------------------------------- items

async function showItems(req, res) {
  const filters = parseItemFilters(req.query);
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
const changeStatus = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.setItemStatus(adminUser, id, String(req.body.status || '')));
const deleteItem = (req, res) => act(req, res, '/admin/items', (adminUser, id) => admin.deleteItem(adminUser, id));

// ----------------------------------------------------------------- reports

async function showReports(req, res) {
  const filters = parseReportFilters(req.query);
  const { reports, total } = await reportModel.searchForAdmin(filters.status === 'all' ? '' : filters.status, {
    limit: PER_PAGE, offset: (filters.page - 1) * PER_PAGE,
  });
  res.render('admin/reports', {
    title: 'Suspicious reports',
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

module.exports = {
  dashboard, showUsers, disableUser, enableUser, showItems, hideItem, unhideItem, changeStatus,
  deleteItem, showReports, dismissReport, actionReport,
};
