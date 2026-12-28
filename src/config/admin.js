
const ACTIONS = {
  disableUser: 'disable_user',
  enableUser: 'enable_user',
  resetTwoFactor: 'reset_two_factor',
  hideItem: 'hide_item',
  unhideItem: 'unhide_item',
  deleteItem: 'delete_item',
  setStatus: 'set_status',
  dismissReport: 'dismiss_report',
  actionReport: 'action_report',
};

const PER_PAGE = 20;
const RECENT_ACTIONS = 15;

module.exports = { ACTIONS, PER_PAGE, RECENT_ACTIONS };
