const { promisify } = require('util');
const userModel = require('../models/user.model');
const { can } = require('../config/permissions');
const { SESSION_MAX_HOURS, settings } = require('../config/security');

// A session ends when the password changed since it began (session_version), and a fixed time after
// login however busy it is (the idle timeout is the cookie's, see config/session.js).
function sessionStillValid(session, user) {
  const age = Date.now() - (session.startedAt || 0);
  return session.sessionVersion === user.session_version && age < SESSION_MAX_HOURS * 60 * 60 * 1000;
}

// Reads the user on every request, so disabling an account or changing a role applies at once.
async function loadUser(req, res, next) {
  const { userId } = req.session;
  if (userId) {
    const user = await userModel.findById(userId);
    if (user && user.is_active && sessionStillValid(req.session, user)) {
      req.user = user;
      res.locals.currentUser = user;
    } else {
      // account gone or disabled, password changed elsewhere, or the session is too old: start over
      await promisify(req.session.regenerate.bind(req.session))();
    }
  }
  next();
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  req.flash({ errors: ['Please log in to continue.'] });
  return res.redirect('/login');
}

// Needs a login and the permission (config/permissions.js): visitors go to /login, others get a 403.
function authorize(permission) {
  return (req, res, next) => {
    if (!req.user) return requireLogin(req, res, next);
    if (!can(req.user, permission)) {
      return next(Object.assign(new Error('Not allowed'), { status: 403 }));
    }
    return next();
  };
}

// An admin must have two-factor login. Until it is on, the only pages open are the setup page,
// log out and the health check, so a stolen admin password alone is not enough.
const OPEN_TO_UNPROTECTED_ADMIN = /^\/(profile\/2fa(\/|$)|logout$|healthz$)/;
const needsTwoFactorSetup = (user) => Boolean(settings.requireAdminTwoFactor && user && user.role === 'admin' && !user.totp_enabled);

// for the photo routes, which come before the flash middleware: refused outright, there is no page to redirect to
function blockUnprotectedAdmin(req, res, next) {
  if (needsTwoFactorSetup(req.user)) return next(Object.assign(new Error('Two-factor setup needed'), { status: 403 }));
  return next();
}

function requireAdminTwoFactor(req, res, next) {
  if (!needsTwoFactorSetup(req.user) || OPEN_TO_UNPROTECTED_ADMIN.test(req.path)) return next();
  req.flash({ errors: ['Admin accounts need two-factor login. Set it up to continue.'] });
  return res.redirect('/profile/2fa');
}

// keeps logged-in users off the register and login forms
function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  return next();
}

module.exports = {
  loadUser, requireLogin, authorize, requireGuest, requireAdminTwoFactor, blockUnprotectedAdmin, sessionStillValid,
};
