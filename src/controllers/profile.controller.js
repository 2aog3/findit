const userModel = require('../models/user.model');
const { validatePhone, splitPhone } = require('../validators/phone.validator');
const { COUNTRIES } = require('../config/phone-countries');

async function show(req, res) {
  // After a failed save, show what was typed rather than what is stored.
  const values = res.locals.flash?.old || splitPhone(await userModel.findPhone(req.user.id));
  res.render('profile/index', { title: 'Your profile', values, countries: COUNTRIES });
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

module.exports = { show, update };
