const { promisify } = require('util');
const userModel = require('../models/user.model');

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

function requireLogin(req, res, next) {
  if (req.user) return next();
  req.flash({ errors: ['Please log in to continue.'] });
  return res.redirect('/login');
}

function requireAdmin(req, res, next) {
  if (!req.user) return requireLogin(req, res, next);
  if (req.user.role !== 'admin') {
    return next(Object.assign(new Error('Admins only'), { status: 403 }));
  }
  return next();
}

// Keeps logged-in users away from the register and login forms.
function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  return next();
}

module.exports = { loadUser, requireLogin, requireAdmin, requireGuest };
