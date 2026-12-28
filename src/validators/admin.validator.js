// Filters of the admin lists, and the ids and values of the admin forms. Every choice is checked against a fixed list.
const { TYPES, STATUSES, CATEGORIES } = require('../config/lists');
const {
  z, idSchema, pageSchema, searchText, choice,
} = require('./schema');

const VISIBILITY = ['visible', 'hidden', 'flagged'];
const USER_STATUSES = ['active', 'disabled'];
const REPORT_STATUSES = ['pending', 'dismissed', 'actioned'];

const userFiltersSchema = z.object({
  q: searchText(100),
  status: choice(USER_STATUSES),
  page: pageSchema,
});

const itemFiltersSchema = z.object({
  q: searchText(100),
  type: choice(TYPES),
  status: choice(STATUSES),
  category: choice(CATEGORIES),
  visibility: choice(VISIBILITY),
  // one item, linked from a report
  id: idSchema.optional().catch(undefined),
  page: pageSchema,
});

// pending reports by default; "all" shows the history
const reportFiltersSchema = z.object({
  status: choice([...REPORT_STATUSES, 'all'], 'pending'),
  page: pageSchema,
});

// After a POST the admin returns to their list. Only an admin list address is accepted, so a forged form cannot redirect elsewhere.
const backSchema = z.string().trim().regex(/^\/admin\/(users|items|reports)(\?[\w=&%.+-]*)?$/);

// id from an address as a number, or null (the controller answers 404)
// status of the override form; anything outside the list becomes '' and the service refuses it
const statusBody = z.object({ status: choice(STATUSES) });

const parseId = (value) => {
  const result = idSchema.safeParse(value);
  return result.success ? result.data : null;
};
const parseUserFilters = (query = {}) => userFiltersSchema.parse(query);
const parseItemFilters = (query = {}) => itemFiltersSchema.parse(query);
const parseReportFilters = (query = {}) => reportFiltersSchema.parse(query);
const safeBack = (value, fallback) => {
  const result = backSchema.safeParse(value);
  return result.success ? result.data : fallback;
};

module.exports = {
  parseId,
  parseUserFilters,
  parseItemFilters,
  parseReportFilters,
  safeBack,
  statusBody,
  userFiltersSchema,
  itemFiltersSchema,
  reportFiltersSchema,
  VISIBILITY,
  USER_STATUSES,
  REPORT_STATUSES,
};
