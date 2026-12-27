const userModel = require('../models/user.model');
const { validatePhone, splitPhone } = require('../validators/phone.validator');
const { COUNTRIES } = require('../config/phone-countries');

// A saved number is shown read-only. The form appears when there is no number yet, after
// "Change" (?edit=1), and again after a failed save so the mistake can be fixed.
async function show(req, res) {
  const phone = await userModel.findPhone(req.user.id);
  const typed = res.locals.flash?.old;
  const editing = !phone || req.query.edit === '1' || Boolean(typed);

  res.render('profile/index', {
    title: 'Your profile',
    phone,
    editing,
    // After a failed save, show what was typed rather than what is stored.
    values: typed || splitPhone(phone),
    countries: COUNTRIES,
  });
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

module.exports = { show, update, removePhone };
