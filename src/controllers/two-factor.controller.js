const bcrypt = require('bcrypt');
const userModel = require('../models/user.model');
const { today } = require('../validators/item.validator');
const totp = require('../services/totp.service');
const securityLog = require('../services/security-log.service');
const { startSession, saveSession } = require('../middleware/session-login');
const { finishLogin, LOGIN_FAILED } = require('./auth.controller');
const {
  LOCKOUT_FAILURES, LOCKOUT_MINUTES, PENDING_LOGIN_MINUTES, RECOVERY_CODES_LOW,
} = require('../config/security');
const { can } = require('../config/permissions');

const { EVENTS } = securityLog;
const WRONG_CODE = 'That code is not correct.';

// Checks what the person typed: a 6-digit authenticator code, or a recovery code. A code works
// once. Returns 'code', 'recovery' or null.
async function checkSecondFactor(userId, input) {
  const stored = await userModel.findTotp(userId);
  if (!stored || !stored.totp_enabled) return null;
  const typed = totp.normalizeCode(input);

  if (/^\d{6}$/.test(typed)) {
    const counter = totp.checkCode(totp.decryptSecret(stored.totp_secret), typed, stored.totp_last_counter);
    // saveTotpCounter only moves forward, so two requests with one code cannot both pass
    return counter !== null && (await userModel.saveTotpCounter(userId, counter)) ? 'code' : null;
  }
  for (const row of await userModel.findUnusedRecoveryCodes(userId)) {
    if (await totp.recoveryCodeMatches(typed, row.code_hash)) {
      return (await userModel.useRecoveryCode(row.id)) ? 'recovery' : null;
    }
  }
  return null;
}

// ---------------------------------------------------------------- login, second step

const pendingUserId = (req) => {
  const pending = req.session.pendingLogin;
  return pending && Date.now() - pending.at < PENDING_LOGIN_MINUTES * 60 * 1000 ? pending.userId : null;
};

function showLoginCode(req, res) {
  if (!pendingUserId(req)) return res.redirect('/login');
  return res.render('security/login-code', { title: 'Two-factor login' });
}

async function verifyLoginCode(req, res) {
  const userId = pendingUserId(req);
  if (!userId) {
    req.flash({ errors: ['Your login timed out. Start again.'] });
    return res.redirect('/login');
  }
  const user = await userModel.findById(userId);
  const row = user ? await userModel.findByEmail(user.email) : null;
  if (!row || !user.is_active || row.is_locked) {
    delete req.session.pendingLogin;
    req.flash({ errors: [LOGIN_FAILED] });
    return res.redirect('/login');
  }

  const used = await checkSecondFactor(userId, req.body.code);
  if (!used) {
    // wrong codes count towards the same lockout as wrong passwords
    const lockedNow = await userModel.registerFailedLogin(userId, { limit: LOCKOUT_FAILURES, minutes: LOCKOUT_MINUTES });
    await securityLog.record(EVENTS.twoFactorFailed, { userId, ip: req.ip });
    if (lockedNow) {
      await securityLog.record(EVENTS.accountLocked, { userId, ip: req.ip, detail: `${LOCKOUT_MINUTES} minutes` });
      delete req.session.pendingLogin;
      req.flash({ errors: [LOGIN_FAILED] });
      return res.redirect('/login');
    }
    req.flash({ errors: [WRONG_CODE] });
    return res.redirect('/login/2fa');
  }
  if (used === 'recovery') await securityLog.record(EVENTS.recoveryCodeUsed, { userId, ip: req.ip });
  return finishLogin(req, res, row);
}

// ---------------------------------------------------------------- setup and removal

// `recoveryCodes` are new ones to show. They go straight into this response and are never stored in plain
// text, not even in the session, so there is no redirect after making them.
async function renderSettings(req, res, { enabled = req.user.totp_enabled, recoveryCodes = null } = {}) {
  const setup = enabled ? null : req.session.totpSetup;
  const remaining = enabled ? await userModel.countRecoveryCodes(req.user.id) : 0;
  res.set('Cache-Control', 'no-store');
  res.render('security/two-factor', {
    title: 'Two-factor settings',
    enabled,
    recoveryCodes,
    today: today(),
    lowCodes: RECOVERY_CODES_LOW,
    qr: setup ? (await totp.newSetupFrom(setup.secret, req.user.email)) : null,
    secret: setup ? setup.secret : null,
    remaining,
    required: can(req.user, 'admin:access'),
  });
}

const show = (req, res) => renderSettings(req, res);

// Needs the password: otherwise someone at an unlocked computer could add their own authenticator
// and lock the owner out. enable() works only with the secret made here.
async function start(req, res) {
  if (req.user.totp_enabled) return res.redirect('/profile/2fa');
  if (!(await bcrypt.compare(String(req.body.current_password || ''), await userModel.findPasswordHash(req.user.id) || ''))) {
    req.flash({ errors: ['That password is not correct.'] });
    return res.redirect('/profile/2fa');
  }
  req.session.totpSetup = { secret: (await totp.newSetup(req.user.email)).secret };
  return res.redirect('/profile/2fa');
}

async function enable(req, res) {
  const setup = req.session.totpSetup;
  if (!setup) return res.redirect('/profile/2fa');
  const counter = totp.checkCode(setup.secret, totp.normalizeCode(req.body.code));
  if (counter === null) {
    req.flash({ errors: [WRONG_CODE] });
    return res.redirect('/profile/2fa');
  }

  const codes = totp.newRecoveryCodes();
  const hashes = await Promise.all(codes.map(totp.hashRecoveryCode));
  await userModel.enableTotp(req.user.id, totp.encryptSecret(setup.secret), counter, hashes);
  await securityLog.record(EVENTS.twoFactorEnabled, { userId: req.user.id, ip: req.ip });

  // the account just became safer to log in to; end every other session and start this one fresh
  const version = await userModel.bumpSessionVersion(req.user.id);
  await startSession(req, req.user, version);
  res.locals.flash = { success: 'Two-factor login is on. Save your recovery codes now: they are shown only once.' };
  return renderSettings(req, res, { enabled: true, recoveryCodes: codes });
}

// New recovery codes, after a code from the app (or a recovery code). The password alone is not enough:
// with new codes one could turn two-factor off. The old codes stop working.
async function regenerate(req, res) {
  const back = (message) => {
    req.flash({ errors: [message] });
    return res.redirect('/profile/2fa');
  };
  if (!req.user.totp_enabled) return back('Turn on two-factor login first.');

  const code = String(req.body.code || '');
  if (!code) return back('Type a code from your app, or a recovery code.');
  if (!(await checkSecondFactor(req.user.id, code))) return back(WRONG_CODE);

  const codes = totp.newRecoveryCodes();
  await userModel.replaceRecoveryCodes(req.user.id, await Promise.all(codes.map(totp.hashRecoveryCode)));
  await securityLog.record(EVENTS.recoveryCodesRegenerated, { userId: req.user.id, ip: req.ip });
  res.locals.flash = { success: 'New recovery codes made. The old ones no longer work.' };
  return renderSettings(req, res, { enabled: true, recoveryCodes: codes });
}

async function disable(req, res) {
  const back = (message) => {
    req.flash({ errors: [message] });
    return res.redirect('/profile/2fa');
  };
  if (can(req.user, 'admin:access')) return back('Admin accounts must keep two-factor login on.');

  const passwordOk = await bcrypt.compare(String(req.body.current_password || ''), await userModel.findPasswordHash(req.user.id) || '');
  const factor = passwordOk ? await checkSecondFactor(req.user.id, req.body.code) : null;
  if (!passwordOk || !factor) return back('The password or the code is not correct.');

  await userModel.disableTotp(req.user.id);
  await securityLog.record(EVENTS.twoFactorDisabled, { userId: req.user.id, ip: req.ip });
  const version = await userModel.bumpSessionVersion(req.user.id);
  await startSession(req, req.user, version);
  req.flash({ success: 'Two-factor login is off.' });
  await saveSession(req);
  return res.redirect('/profile/2fa');
}

module.exports = {
  showLoginCode, verifyLoginCode, show, start, enable, regenerate, disable, checkSecondFactor,
};
