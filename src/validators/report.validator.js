const { z, asText, formErrors } = require('./schema');

const REASON_MIN = 10;
const REASON_MAX = 255;

const reportSchema = z.object({
  reason: z.string()
    .min(1, 'Say why this item looks suspicious.')
    .min(REASON_MIN, `The reason must be at least ${REASON_MIN} characters.`)
    .max(REASON_MAX, `The reason must be ${REASON_MAX} characters or fewer.`),
});

// The column holds 255 characters.
function validateReport(body = {}) {
  const reason = asText(body.reason).replace(/\r\n/g, '\n').trim();
  return { values: { reason }, errors: formErrors(reportSchema, { reason }) };
}

module.exports = { validateReport, REASON_MIN, REASON_MAX };
