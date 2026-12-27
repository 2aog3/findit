const { validateClaim, PROOF_MIN, PROOF_MAX } = require('../../src/validators/claim.validator');

describe('validateClaim', () => {
  it('accepts a proof of a sensible length and trims it', () => {
    const { values, errors } = validateClaim({ proof: '  A red sticker on the back.  ' });
    expect(errors).toEqual([]);
    expect(values.proof).toBe('A red sticker on the back.');
  });

  it('requires a proof', () => {
    expect(validateClaim({}).errors).toHaveLength(1);
    expect(validateClaim({ proof: '   ' }).errors).toHaveLength(1);
    expect(validateClaim(undefined).errors).toHaveLength(1);
  });

  it('enforces the minimum and maximum lengths', () => {
    expect(validateClaim({ proof: 'a'.repeat(PROOF_MIN - 1) }).errors).toHaveLength(1);
    expect(validateClaim({ proof: 'a'.repeat(PROOF_MIN) }).errors).toEqual([]);
    expect(validateClaim({ proof: 'a'.repeat(PROOF_MAX) }).errors).toEqual([]);
    expect(validateClaim({ proof: 'a'.repeat(PROOF_MAX + 1) }).errors).toHaveLength(1);
  });

  it('counts a browser line break as one character', () => {
    // PROOF_MAX characters once \r\n is counted as one, so it is accepted.
    const proof = `${'a'.repeat(PROOF_MAX - 2)}\r\nb`;
    expect(proof.length).toBe(PROOF_MAX + 1);
    expect(validateClaim({ proof }).errors).toEqual([]);
  });

  it('ignores a proof sent twice (an array)', () => {
    expect(validateClaim({ proof: ['a'.repeat(20), 'b'.repeat(20)] }).errors).toHaveLength(1);
  });
});
