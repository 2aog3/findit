const { z, asText, formErrors } = require('./schema');

const REASON_MIN = 10;
const REASON_MAX = 255;

const EMPTY = {
  suspicious: 'Say why this item looks suspicious.',
  handover: 'Say what went wrong with the handover.',
};

const reportSchema = (kind) => z.object({
  reason: z.string()
    .min(1, EMPTY[kind])
    .min(REASON_MIN, `The reason must be at least ${REASON_MIN} characters.`)
    .max(REASON_MAX, `The reason must be ${REASON_MAX} characters or fewer.`),
});

function validateReport(body = {}, kind = 'suspicious') {
  const reason = asText(body.reason).replace(/\r\n/g, '\n').trim();
  return { values: { reason }, errors: formErrors(reportSchema(kind), { reason }) };
}

module.exports = { validateReport, REASON_MIN, REASON_MAX };
