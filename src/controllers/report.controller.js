const reportModel = require('../models/report.model');
const { validateReport } = require('../validators/report.validator');

// Flags an item for an admin to review. Nothing is hidden or changed by a report.
async function create(req, res) {
  const { item } = req;
  const back = `/items/${item.id}`;

  if (item.user_id === req.user.id) {
    req.flash({ errors: ['You cannot report your own item.'] });
    return res.redirect(back);
  }

  const { values, errors } = validateReport(req.body);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(back);
  }

  try {
    const created = await reportModel.create(item.id, req.user.id, values.reason);
    req.flash(created
      ? { success: 'Thank you. An admin will review this item.' }
      : { errors: ['You cannot report this item.'] });
  } catch (error) {
    // The unique key (item, reporter) stops a second report.
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    req.flash({ errors: ['You have already reported this item.'] });
  }
  return res.redirect(back);
}

module.exports = { create };
