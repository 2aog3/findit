const { promisify } = require('util');
const userModel = require('../models/user.model');
const { can } = require('../config/permissions');

// Reads the user on every request, so disabling an account or changing a role applies at once.
async function loadUser(req, res, next) {
  const { userId } = req.session;
  if (userId) {
    const user = await userModel.findById(userId);
    if (user && user.is_active) {
      req.user = user;
      res.locals.currentUser = user;
    } else {
      // account gone or disabled: start over with an empty session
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

// keeps logged-in users off the register and login forms
function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  return next();
}

module.exports = {
  loadUser, requireLogin, authorize, requireGuest,
};
