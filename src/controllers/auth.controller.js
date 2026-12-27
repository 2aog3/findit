const { promisify } = require('util');
const bcrypt = require('bcrypt');
const userModel = require('../models/user.model');
const { validateRegistration, validateLogin } = require('../validators/auth.validator');
const { BCRYPT_COST, LOCKOUT_FAILURES, LOCKOUT_MINUTES } = require('../config/security');
const { SESSION_COOKIE } = require('../config/session');
const { breachedPasswordError } = require('../services/pwned.service');
const securityLog = require('../services/security-log.service');
const { startSession, saveSession } = require('../middleware/session-login');

const { EVENTS } = securityLog;

// compared against for an unknown email, so it takes as long as a wrong password and timing reveals nothing
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_COST);

// The one message for every way a login can fail: wrong password, unknown email, locked account.
// Different messages would tell an attacker which emails have accounts.
const LOGIN_FAILED = 'Email or password is incorrect.';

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

  const breached = await breachedPasswordError(password);
  if (breached) return fail([breached]);

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  try {
    await userModel.create({ ...values, passwordHash });
  } catch (error) {
    // the UNIQUE key decides, so two simultaneous requests cannot both win
    if (error.code === 'ER_DUP_ENTRY') return fail(['That email is already registered.']);
    throw error;
  }

  req.flash({ success: 'Account created. You can log in now.' });
  return res.redirect('/login');
}

// Everything after a correct password and, when it is on, a correct two-factor code.
async function finishLogin(req, res, user) {
  await userModel.clearFailedLogins(user.id);
  await startSession(req, user);
  req.flash({ success: `Welcome, ${user.name}.` });
  await saveSession(req);
  await securityLog.record(EVENTS.login, { userId: user.id, ip: req.ip });

  res.locals.loginSucceeded = true;
  return res.redirect('/');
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

  if (!user) {
    await securityLog.record(EVENTS.loginFailed, { ip: req.ip, detail: 'unknown account' });
    return fail([LOGIN_FAILED]);
  }
  // A locked account refuses even the right password, and says the same thing as a wrong one.
  if (user.is_locked) {
    await securityLog.record(EVENTS.loginBlocked, { userId: user.id, ip: req.ip });
    return fail([LOGIN_FAILED]);
  }
  if (!passwordMatches) {
    const lockedNow = await userModel.registerFailedLogin(user.id, { limit: LOCKOUT_FAILURES, minutes: LOCKOUT_MINUTES });
    await securityLog.record(EVENTS.loginFailed, { userId: user.id, ip: req.ip });
    if (lockedNow) await securityLog.record(EVENTS.accountLocked, { userId: user.id, ip: req.ip, detail: `${LOCKOUT_MINUTES} minutes` });
    return fail([LOGIN_FAILED]);
  }
  if (!user.is_active) return fail(['This account has been disabled.']);

  if (user.totp_enabled) {
    // password is right, the code is still to come: remember who, for a few minutes, without logging in
    await promisify(req.session.regenerate.bind(req.session))();
    req.session.pendingLogin = { userId: user.id, at: Date.now() };
    await saveSession(req);
    res.locals.loginSucceeded = true;
    return res.redirect('/login/2fa');
  }
  return finishLogin(req, res, user);
}

async function logout(req, res) {
  await promisify(req.session.destroy.bind(req.session))();
  res.clearCookie(SESSION_COOKIE);
  res.redirect('/login');
}

module.exports = {
  showRegister, showLogin, register, login, logout, finishLogin, LOGIN_FAILED,
};
