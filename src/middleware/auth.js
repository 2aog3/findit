const { promisify } = require('util');
const userModel = require('../models/user.model');
const { can } = require('../config/permissions');

// Reads the user from the database on every request, so disabling an account
// or changing a role takes effect immediately.
async function loadUser(req, res, next) {
  const { userId } = req.session;
  if (userId) {
    const user = await userModel.findById(userId);
    if (user && user.is_active) {
      req.user = user;
      res.locals.currentUser = user;
    } else {
      // The account is gone or disabled: start over with an empty session.
      await promisify(req.session.regenerate.bind(req.session))();
    }
  }
  next();
}

// Logged in at all. A visitor is sent to the login page.
function requireLogin(req, res, next) {
  if (req.user) return next();
  req.flash({ errors: ['Please log in to continue.'] });
  return res.redirect('/login');
}

// Logged in, and allowed to do this kind of thing (see config/permissions.js).
// A visitor goes to the login page, a logged-in user without the permission gets a 403.
function authorize(permission) {
  return (req, res, next) => {
    if (!req.user) return requireLogin(req, res, next);
    if (!can(req.user, permission)) {
      return next(Object.assign(new Error('Not allowed'), { status: 403 }));
    }
    return next();
  };
}

// Keeps logged-in users away from the register and login forms.
function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  return next();
}

module.exports = {
  loadUser, requireLogin, authorize, requireGuest,
};
