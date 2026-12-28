const securityEvents = require('../models/security-event.model');

// The event names. Only these and fixed `detail` texts are ever written: never a password, a code,
// a token or text typed by a user.
const EVENTS = {
  login: 'login',
  loginFailed: 'login_failed',
  loginBlocked: 'login_blocked',
  accountLocked: 'account_locked',
  twoFactorFailed: 'two_factor_failed',
  recoveryCodeUsed: 'recovery_code_used',
  recoveryCodesRegenerated: 'recovery_codes_regenerated',
  twoFactorEnabled: 'two_factor_enabled',
  twoFactorDisabled: 'two_factor_disabled',
  passwordChanged: 'password_changed',
  adminDisabledUser: 'admin_disabled_user',
  adminEnabledUser: 'admin_enabled_user',
  adminResetTwoFactor: 'admin_reset_two_factor',
  adminDeletedItem: 'admin_deleted_item',
};

const LABELS = {
  login: 'Logged in',
  login_failed: 'Failed login',
  login_blocked: 'Login refused: account locked',
  account_locked: 'Account locked',
  two_factor_failed: 'Wrong two-factor code',
  recovery_code_used: 'Recovery code used',
  recovery_codes_regenerated: 'New recovery codes made',
  two_factor_enabled: 'Two-factor turned on',
  two_factor_disabled: 'Two-factor turned off',
  password_changed: 'Password changed',
  admin_disabled_user: 'Admin disabled an account',
  admin_enabled_user: 'Admin enabled an account',
  admin_reset_two_factor: 'Admin reset two-factor login',
  admin_deleted_item: 'Admin deleted an item',
};

// Best effort, like notifications: a logging failure never breaks the request.
async function record(event, { userId = null, ip = null, detail = '' } = {}) {
  try {
    await securityEvents.create({ userId, event, ip, detail: detail.slice(0, 255) });
  } catch (error) {
    console.error(`Could not write security event ${event}:`, error.message);
  }
}

module.exports = { record, EVENTS, LABELS };
