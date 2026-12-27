const { validatePhone, splitPhone, whatsappUrl } = require('../../src/validators/phone.validator');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../../src/config/phone-countries');

const check = (phone, phone_country = 'JO') => validatePhone({ phone, phone_country });

describe('validatePhone', () => {
  it('stores a Jordan mobile number in E.164, with or without the leading 0', () => {
    expect(check('0791234567').phone).toBe('+962791234567');
    expect(check('791234567').phone).toBe('+962791234567');
    expect(check('07 9123 4567').phone).toBe('+962791234567');
    expect(check('0791234567').errors).toEqual([]);
  });

  it('uses the calling code of the chosen country', () => {
    expect(check('7911 123456', 'GB').phone).toBe('+447911123456');
    expect(check('(650) 253-0000', 'US').phone).toBe('+16502530000');
    expect(check('1012345678', 'EG').phone).toBe('+201012345678');
  });

  it('leaves the number empty, which removes it', () => {
    expect(check('')).toMatchObject({ phone: null, errors: [] });
    expect(check('   ')).toMatchObject({ phone: null, errors: [] });
    expect(validatePhone({})).toMatchObject({ phone: null, errors: [] });
  });

  it('rejects numbers that are wrong for the country', () => {
    expect(check('0191234567').errors).toHaveLength(1);
    expect(check('12345').errors).toHaveLength(1);
    expect(check('079123456789012').errors).toHaveLength(1);
    expect(check('abcdefghij').errors).toHaveLength(1);
    expect(check('0791234567', 'GB').errors).toHaveLength(1);
  });

  it('asks for the number without a country code', () => {
    expect(check('+962791234567').errors).toEqual([expect.stringContaining('without the country code')]);
    expect(check('00962791234567').errors).toHaveLength(1);
    // Another country's number cannot slip in under the Jordan dropdown.
    expect(check('+447911123456', 'JO').phone).toBeNull();
  });

  it('rejects an unknown country', () => {
    expect(validatePhone({ phone: '0791234567', phone_country: 'XX' }).errors).toHaveLength(1);
    expect(validatePhone({ phone: '0791234567', phone_country: ['JO', 'GB'] }).phone).toBe('+962791234567');
  });

  it('ignores a number sent twice (an array)', () => {
    expect(validatePhone({ phone: ['0791234567', '0791234568'], phone_country: 'JO' }).phone).toBeNull();
  });

  it('keeps what was typed so the form can show it again', () => {
    expect(check('0191234567', 'GB').values).toEqual({ phone_country: 'GB', phone: '0191234567' });
  });
});

describe('splitPhone', () => {
  it('turns a stored number back into country and local digits', () => {
    expect(splitPhone('+962791234567')).toEqual({ phone_country: 'JO', phone: '07 9123 4567' });
    expect(splitPhone('+442071838750')).toMatchObject({ phone_country: 'GB' });
  });

  it('falls back to Jordan with no number', () => {
    expect(splitPhone(null)).toEqual({ phone_country: 'JO', phone: '' });
  });

  it('round-trips through the validator', () => {
    const { phone_country, phone } = splitPhone('+962791234567');
    expect(validatePhone({ phone_country, phone }).phone).toBe('+962791234567');
  });
});

describe('whatsappUrl', () => {
  it('builds a wa.me link from digits only', () => {
    expect(whatsappUrl('+962791234567')).toBe('https://wa.me/962791234567');
  });

  it('gives nothing for a missing or odd value', () => {
    expect(whatsappUrl(null)).toBeNull();
    expect(whatsappUrl('')).toBeNull();
    expect(whatsappUrl('962791234567')).toBeNull();
    expect(whatsappUrl('+962791234567/../x')).toBeNull();
    expect(whatsappUrl('+9627"onmouseover="x')).toBeNull();
  });
});

describe('country list', () => {
  it('starts with Jordan and has a calling code for every country', () => {
    expect(COUNTRIES[0]).toMatchObject({ code: DEFAULT_COUNTRY, label: 'Jordan (+962)' });
    COUNTRIES.forEach((country) => expect(country.callingCode).toMatch(/^\d{1,3}$/));
    expect(COUNTRIES.length).toBeGreaterThan(200);
    expect(new Set(COUNTRIES.map((country) => country.code)).size).toBe(COUNTRIES.length);
  });
});
