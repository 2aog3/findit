const userModel = require('../models/user.model');
const { validatePhone, splitPhone } = require('../validators/phone.validator');
const { validateName } = require('../validators/name.validator');
const { COUNTRIES } = require('../config/phone-countries');

// A saved number is shown read-only. The phone form appears when there is no number yet,
// after "Change" (?edit=1), and again after a failed save so the mistake can be fixed.
// The name form is always there. After a failed save, `old` holds what was typed in
// whichever form failed, so each form checks for its own fields.
async function show(req, res) {
  const phone = await userModel.findPhone(req.user.id);
  const typed = res.locals.flash?.old || {};
  const phoneTyped = typed.phone_country !== undefined;
  const nameTyped = typed.first_name !== undefined;

  res.render('profile/index', {
    title: 'Your profile',
    phone,
    editing: !phone || req.query.edit === '1' || phoneTyped,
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

module.exports = {
  show, update, updateName, removePhone,
};
