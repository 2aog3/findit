const { z, asText, formErrors, idSchema } = require('./schema');

const PROOF_MIN = 10;
const PROOF_MAX = 1000;
const NOT_YOUR_LOST_ITEM = 'Choose one of your own open lost reports, or none.';

const claimSchema = z.object({
  proof: z.string()
    .min(1, 'Explain how you can prove this item is yours.')
    .min(PROOF_MIN, `The proof must be at least ${PROOF_MIN} characters.`)
    .max(PROOF_MAX, `The proof must be ${PROOF_MAX} characters or fewer.`),
  lost_item_id: z.string().refine((value) => value === '' || idSchema.safeParse(value).success, NOT_YOUR_LOST_ITEM),
});

function validateClaim(body = {}) {
  // browsers send a line break as two characters; count it as one
  const proof = asText(body.proof).trim().replace(/\r\n/g, '\n');
  const values = { proof, lost_item_id: asText(body.lost_item_id) };
  return { values, errors: formErrors(claimSchema, values) };
}

module.exports = { validateClaim, PROOF_MIN, PROOF_MAX, NOT_YOUR_LOST_ITEM };
