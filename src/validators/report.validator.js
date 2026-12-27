const REASON_MIN = 10;
const REASON_MAX = 255;

// A field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value : '';
}

// Why the student thinks the item is suspicious. The column holds 255 characters.
function validateReport(body = {}) {
  // Browsers send line breaks as two characters; count them as one.
  const reason = text(body.reason).replace(/\r\n/g, '\n').trim();
  const errors = [];

  if (!reason) errors.push('Say why this item looks suspicious.');
  else if (reason.length < REASON_MIN) errors.push(`The reason must be at least ${REASON_MIN} characters.`);
  else if (reason.length > REASON_MAX) errors.push(`The reason must be ${REASON_MAX} characters or fewer.`);

  return { values: { reason }, errors };
}

module.exports = { validateReport, REASON_MIN, REASON_MAX };
