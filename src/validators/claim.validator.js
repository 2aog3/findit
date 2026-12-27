const PROOF_MIN = 10;
const PROOF_MAX = 1000;

// A field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// The proof is what the claimant says only the owner would know.
function validateClaim(body = {}) {
  // Browsers send line breaks as two characters; count them as one.
  const proof = text(body.proof).replace(/\r\n/g, '\n');
  const errors = [];

  if (!proof) errors.push('Explain how you can prove this item is yours.');
  else if (proof.length < PROOF_MIN) errors.push(`The proof must be at least ${PROOF_MIN} characters.`);
  else if (proof.length > PROOF_MAX) errors.push(`The proof must be ${PROOF_MAX} characters or fewer.`);

  return { values: { proof }, errors };
}

module.exports = { validateClaim, PROOF_MIN, PROOF_MAX };
