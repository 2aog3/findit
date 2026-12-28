const { promisify } = require('util');
const userModel = require('../models/user.model');
const { can } = require('../config/permissions');
const { SESSION_MAX_HOURS, settings } = require('../config/security');

// ends on a password change or after a fixed time, however busy (idle timeout is the cookie's)
function sessionStillValid(session, user) {
  const age = Date.now() - (session.startedAt || 0);
  return session.sessionVersion === user.session_version && age < SESSION_MAX_HOURS * 60 * 60 * 1000;
}

// read on every request, so disabling or changing a role applies at once
async function loadUser(req, res, next) {
  const { userId } = req.session;
  if (userId) {
    const user = await userModel.findById(userId);
    if (user && user.is_active && sessionStillValid(req.session, user)) {
      req.user = user;
      res.locals.currentUser = user;
    } else {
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

function authorize(permission) {
  return (req, res, next) => {
    if (!req.user) return requireLogin(req, res, next);
    if (!can(req.user, permission)) {
      return next(Object.assign(new Error('Not allowed'), { status: 403 }));
    }
    return next();
  };
}

// until an admin has two-factor, only its setup page opens, so a stolen password isn't enough
const OPEN_TO_UNPROTECTED_ADMIN = /^\/(profile\/2fa(\/|$)|logout$|healthz$)/;
const needsTwoFactorSetup = (user) => Boolean(settings.requireAdminTwoFactor && user && user.role === 'admin' && !user.totp_enabled);

// photo routes come before flash, so refuse outright instead of redirecting
function blockUnprotectedAdmin(req, res, next) {
  if (needsTwoFactorSetup(req.user)) return next(Object.assign(new Error('Two-factor setup needed'), { status: 403 }));
  return next();
}

function requireAdminTwoFactor(req, res, next) {
  if (!needsTwoFactorSetup(req.user) || OPEN_TO_UNPROTECTED_ADMIN.test(req.path)) return next();
  req.flash({ errors: ['Admin accounts need two-factor login. Set it up to continue.'] });
  return res.redirect('/profile/2fa');
}

function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  return next();
}

module.exports = {
  loadUser, requireLogin, authorize, requireGuest, requireAdminTwoFactor, blockUnprotectedAdmin, sessionStillValid,
};
