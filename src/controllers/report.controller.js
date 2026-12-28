const reportModel = require('../models/report.model');
const { validateReport } = require('../validators/report.validator');

// the server picks the kind, so the browser can't
const KIND_FOR_STATUS = { open: 'suspicious', claimed: 'handover' };

async function create(req, res) {
  const { item } = req;
  const back = `/items/${item.id}`;

  if (item.user_id === req.user.id) {
    req.flash({ errors: ['You cannot report your own item.'] });
    return res.redirect(back);
  }

  const kind = KIND_FOR_STATUS[item.status];
  if (!kind) {
    req.flash({ errors: ['This item has been returned, so it can no longer be reported.'] });
    return res.redirect(back);
  }

  const { values, errors } = validateReport(req.body, kind);
  if (errors.length > 0) {
    req.flash({ errors, old: values });
    return res.redirect(back);
  }

  try {
    const created = await reportModel.create(item.id, req.user.id, values.reason, kind);
    req.flash(created
      ? { success: kind === 'handover' ? 'Thank you. An admin will look into the handover.' : 'Thank you. An admin will review this item.' }
      : { errors: ['You cannot report this item.'] });
  } catch (error) {
    if (error.code !== 'ER_DUP_ENTRY') throw error;
    req.flash({ errors: ['You have already reported this item.'] });
  }
  return res.redirect(back);
}

module.exports = { create };
