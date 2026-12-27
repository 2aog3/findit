const { z, asText, formErrors } = require('./schema');

const PROOF_MIN = 10;
const PROOF_MAX = 1000;

const claimSchema = z.object({
  proof: z.string()
    .min(1, 'Explain how you can prove this item is yours.')
    .min(PROOF_MIN, `The proof must be at least ${PROOF_MIN} characters.`)
    .max(PROOF_MAX, `The proof must be ${PROOF_MAX} characters or fewer.`),
});

// The proof is what the claimant says only the owner would know.
function validateClaim(body = {}) {
  // Browsers send line breaks as two characters; count them as one.
  const proof = asText(body.proof).trim().replace(/\r\n/g, '\n');
  return { values: { proof }, errors: formErrors(claimSchema, { proof }) };
}

module.exports = { validateClaim, PROOF_MIN, PROOF_MAX };
