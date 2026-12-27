// Reads the admin lists' filters from the address, and the ids and values of the admin forms.
// Nothing here trusts the input: every choice is checked against a fixed list.
const { TYPES, STATUSES, CATEGORIES } = require('../config/lists');

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function oneOf(list, value) {
  return list.includes(value) ? value : '';
}

function pageNumber(value) {
  const page = text(value);
  return /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1;
}

// The id in an address, as a number, or null (the controller then answers 404).
function parseId(value) {
  return typeof value === 'string' && /^[1-9]\d{0,8}$/.test(value) ? Number(value) : null;
}

const VISIBILITY = ['visible', 'hidden', 'flagged'];
const USER_STATUSES = ['active', 'disabled'];
const REPORT_STATUSES = ['pending', 'dismissed', 'actioned'];

function parseUserFilters(query = {}) {
  return {
    q: text(query.q).slice(0, 100),
    status: oneOf(USER_STATUSES, text(query.status)),
    page: pageNumber(query.page),
  };
}

function parseItemFilters(query = {}) {
  return {
    q: text(query.q).slice(0, 100),
    type: oneOf(TYPES, text(query.type)),
    status: oneOf(STATUSES, text(query.status)),
    category: oneOf(CATEGORIES, text(query.category)),
    visibility: oneOf(VISIBILITY, text(query.visibility)),
    page: pageNumber(query.page),
  };
}

// Reports waiting for a decision are the default; "all" shows the whole history.
function parseReportFilters(query = {}) {
  const status = text(query.status);
  return {
    status: status === 'all' ? 'all' : oneOf(REPORT_STATUSES, status) || 'pending',
    page: pageNumber(query.page),
  };
}

// After a POST the admin goes back to the list they were on, with its filters. Only an admin
// list address is accepted, so a forged form cannot turn this into a redirect to another site.
function safeBack(value, fallback) {
  const back = text(value);
  return /^\/admin\/(users|items|reports)(\?[\w=&%.+-]*)?$/.test(back) ? back : fallback;
}

module.exports = {
  parseId, parseUserFilters, parseItemFilters, parseReportFilters, safeBack, VISIBILITY, USER_STATUSES, REPORT_STATUSES,
};
