// Reads the admin lists' filters from the address, and the ids and values of the admin forms.
// Nothing here trusts the input: every choice is checked against a fixed list.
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
  page: pageSchema,
});

// Reports waiting for a decision are the default; "all" shows the whole history.
const reportFiltersSchema = z.object({
  status: choice([...REPORT_STATUSES, 'all'], 'pending'),
  page: pageSchema,
});

// After a POST the admin goes back to the list they were on, with its filters. Only an admin
// list address is accepted, so a forged form cannot turn this into a redirect to another site.
const backSchema = z.string().trim().regex(/^\/admin\/(users|items|reports)(\?[\w=&%.+-]*)?$/);

// The id in an address, as a number, or null (the controller then answers 404).
// The status chosen in the override form. A value outside the list reaches the service as '',
// which it refuses with a message.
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
