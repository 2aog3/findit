const bcrypt = require('bcrypt');
const userModel = require('../models/user.model');
const { validateNewPassword } = require('../validators/password.validator');
const { breachedPasswordError } = require('../services/pwned.service');
const securityLog = require('../services/security-log.service');
const { startSession, saveSession } = require('../middleware/session-login');
const { BCRYPT_COST, RECOVERY_CODES_LOW } = require('../config/security');
const { validatePhone, splitPhone } = require('../validators/phone.validator');
const { validateName } = require('../validators/name.validator');
const { COUNTRIES } = require('../config/phone-countries');

// A saved number is read-only; the phone form shows when there is none, after "Change" (?edit=1),
// or after a failed save. The name form is always there. After a failed save `old` holds what
// was typed, so each form checks for its own fields.
async function show(req, res) {
  const phone = await userModel.findPhone(req.user.id);
  const typed = res.locals.flash?.old || {};
  const phoneTyped = typed.phone_country !== undefined;
  const nameTyped = typed.first_name !== undefined;

  const codesLeft = req.user.totp_enabled ? await userModel.countRecoveryCodes(req.user.id) : null;

  res.render('profile/index', {
    title: 'Your profile',
    codesLeft,
    lowCodes: RECOVERY_CODES_LOW,
    phone,
    editing: !phone || req.valid.query.edit || phoneTyped,
    values: phoneTyped ? typed : splitPhone(phone),
    nameValues: nameTyped ? typed : { first_name: req.user.first_name, last_name: req.user.last_name },
    countries: COUNTRIES,
  });
}

async function updateName(req, res) {
  const { values, errors } = validateName(req.body);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect('/profile');
  }

  await userModel.updateName(req.user.id, values.first_name, values.last_name);
  req.flash({ success: 'Your name was saved.' });
  return res.redirect('/profile');
}

async function update(req, res) {
  const { values, phone, errors } = validatePhone(req.body);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect('/profile');
  }

  await userModel.updatePhone(req.user.id, phone);
  req.flash({ success: phone ? 'Your WhatsApp number was saved.' : 'Your WhatsApp number was removed.' });
  return res.redirect('/profile');
}

async function removePhone(req, res) {
  await userModel.updatePhone(req.user.id, null);
  req.flash({ success: 'Your WhatsApp number was removed.' });
  return res.redirect('/profile');
}

// Needs the current password, so someone at an unlocked computer cannot take the account over.
// The new password ends every other session (session_version), and this one gets a fresh id.
async function changePassword(req, res) {
  const back = (messages) => {
    req.flash({ errors: messages });
    return res.redirect('/profile');
  };
  const current = String(req.body.current_password || '');
  const hash = await userModel.findPasswordHash(req.user.id);
  if (!(await bcrypt.compare(current, hash))) return back(['Your current password is not correct.']);

  const errors = validateNewPassword(req.body, req.user.email);
  if (current === req.body.password) errors.push('Choose a password you have not used on this account.');
  if (errors.length > 0) return back(errors);
  const breached = await breachedPasswordError(req.body.password);
  if (breached) return back([breached]);

  const version = await userModel.setPassword(req.user.id, await bcrypt.hash(req.body.password, BCRYPT_COST));
  await securityLog.record(securityLog.EVENTS.passwordChanged, { userId: req.user.id, ip: req.ip });
  await startSession(req, req.user, version);
  req.flash({ success: 'Your password was changed. You were logged out on your other devices.' });
  await saveSession(req);
  return res.redirect('/profile');
}

module.exports = {
  show, update, updateName, removePhone, changePassword,
};
