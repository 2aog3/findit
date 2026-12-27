// Fixed values for the admin area, kept in one place like the other lists.

// The names written to admin_actions.action. The log page turns them into words.
const ACTIONS = {
  disableUser: 'disable_user',
  enableUser: 'enable_user',
  hideItem: 'hide_item',
  unhideItem: 'unhide_item',
  deleteItem: 'delete_item',
  setStatus: 'set_status',
  dismissReport: 'dismiss_report',
  actionReport: 'action_report',
};

// Rows per page on the admin lists, and how many log entries the dashboard shows.
const PER_PAGE = 20;
const RECENT_ACTIONS = 15;

module.exports = { ACTIONS, PER_PAGE, RECENT_ACTIONS };
