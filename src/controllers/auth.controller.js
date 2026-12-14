const { promisify } = require('util');
const bcrypt = require('bcrypt');
const userModel = require('../models/user.model');
const { validateRegistration, validateLogin } = require('../validators/auth.validator');
const { BCRYPT_COST } = require('../config/security');
const { SESSION_COOKIE } = require('../config/session');

// Compared against when the email is unknown, so that case takes as long as a
// wrong password and response time does not reveal who has an account.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

function showRegister(req, res) {
  res.render('auth/register', { title: 'Register' });
}

function showLogin(req, res) {
  res.render('auth/login', { title: 'Log in' });
}

async function register(req, res) {
  const { values, password, errors } = validateRegistration(req.body);
  const fail = (messages) => {
    req.flash({ errors: messages, old: values });
    res.redirect('/register');
  };
  if (errors.length > 0) return fail(errors);

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  try {
    await userModel.create({ ...values, passwordHash });
  } catch (error) {
    // The UNIQUE key decides, so two requests at the same moment cannot both win.
    if (error.code === 'ER_DUP_ENTRY') return fail(['That email is already registered.']);
    throw error;
  }

  req.flash({ success: 'Account created. You can log in now.' });
  return res.redirect('/login');
}

async function login(req, res) {
  const { values, password, errors } = validateLogin(req.body);
  const fail = (messages) => {
    req.flash({ errors: messages, old: values });
    res.redirect('/login');
  };
  if (errors.length > 0) return fail(errors);

  const user = await userModel.findByEmail(values.email);
  const passwordMatches = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !passwordMatches) return fail(['Email or password is incorrect.']);
  if (!user.is_active) return fail(['This account has been disabled.']);

  // A new session ID stops session fixation: an ID planted before login is useless.
  await promisify(req.session.regenerate.bind(req.session))();
  req.session.userId = user.id;
  req.flash({ success: `Welcome, ${user.name}.` });
  // Save before redirecting, so the next request is sure to find the session.
  await promisify(req.session.save.bind(req.session))();

  res.locals.loginSucceeded = true;
  return res.redirect('/');
}

async function logout(req, res) {
  await promisify(req.session.destroy.bind(req.session))();
  res.clearCookie(SESSION_COOKIE);
  res.redirect('/login');
}

module.exports = { showRegister, showLogin, register, login, logout };
