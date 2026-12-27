const {
  validatePhone, splitPhone, whatsappUrl, whatsappMessage,
} = require('../../src/validators/phone.validator');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../../src/config/phone-countries');

const check = (phone, phone_country = 'JO') => validatePhone({ phone, phone_country });

describe('validatePhone', () => {
  it.each([
    ['with the leading 0', '0772659854'],
    ['without the leading 0', '772659854'],
    ['with spaces', '07 7265 9854'],
    ['with dashes', '077-2659-854'],
    ['with brackets and dots', '(077) 2659.854'],
    ['with the country code and a plus', '+962 7 7265 9854'],
    ['with the country code and no spaces', '+962772659854'],
    ['with 00 and the country code', '00962772659854'],
    ['with 00 and spaces', '00 962 7 7265 9854'],
    ['with the country code and no plus', '962772659854'],
    ['with spaces around it', '   0772659854  '],
  ])('stores a Jordan number typed %s as E.164', (_, typed) => {
    expect(check(typed)).toMatchObject({ phone: '+962772659854', errors: [] });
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
    expect(check('0772659854', 'GB').errors).toHaveLength(1);
  });

  it('keeps the zero a country needs: it is the library that decides, not us', () => {
    // Italian landlines keep their 0 (+39 06...), while Jordan drops it.
    expect(check('06 1234 5678', 'IT').phone).toBe('+390612345678');
    expect(check('0612345678', 'IT').phone).toBe('+390612345678');
    expect(check('+39 06 1234 5678', 'IT').phone).toBe('+390612345678');
    expect(check('612345678', 'IT').errors).toHaveLength(1);
  });

  it('follows the country code when the number starts with one, whatever the dropdown says', () => {
    expect(check('+447911123456', 'JO').phone).toBe('+447911123456');
    expect(check('00447911123456', 'JO').phone).toBe('+447911123456');
    expect(check('+962772659854', 'GB').phone).toBe('+962772659854');
    expect(check('00962772659854', 'US').phone).toBe('+962772659854');
  });

  it('rejects a number with a country code that is not valid', () => {
    expect(check('+962123').errors).toHaveLength(1);
    expect(check('+', 'JO').errors).toHaveLength(1);
    expect(check('00', 'JO').errors).toHaveLength(1);
    expect(check('+9999999999999').errors).toHaveLength(1);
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

describe('whatsappUrl with a message', () => {
  const NUMBER = '+962791234567';

  it('adds the message, percent-encoded, as the text parameter', () => {
    expect(whatsappUrl(NUMBER, 'Hi, I\'m Sara from FindIt, about Black wallet.'))
      .toBe('https://wa.me/962791234567?text=Hi%2C%20I%27m%20Sara%20from%20FindIt%2C%20about%20Black%20wallet.');
  });

  it('encodes characters that could end or add a parameter', () => {
    const url = whatsappUrl(NUMBER, 'a&b=c#d e?f/g\\h"i<j>k(l)m*n!o\np');
    const [, text] = url.split('?text=');
    expect(url.split('?')).toHaveLength(2);
    expect(text).not.toMatch(/[&=#?/\\"<>()*!\s]/);
    expect(decodeURIComponent(text)).toBe('a&b=c#d e?f/g\\h"i<j>k(l)m*n!o\np');
  });

  it('encodes Arabic and emoji so that they survive', () => {
    const message = 'مرحبا 👋';
    const text = whatsappUrl(NUMBER, message).split('?text=')[1];
    expect(text).toMatch(/^[A-Za-z0-9%._~-]+$/);
    expect(decodeURIComponent(text)).toBe(message);
  });

  it('gives the plain link without a message, and nothing without a valid number', () => {
    expect(whatsappUrl(NUMBER)).toBe('https://wa.me/962791234567');
    expect(whatsappUrl(NUMBER, '')).toBe('https://wa.me/962791234567');
    expect(whatsappUrl(null, 'Hi')).toBeNull();
    expect(whatsappUrl('0791234567', 'Hi')).toBeNull();
  });
});

describe('whatsappMessage', () => {
  it('says who is writing and which item it is about', () => {
    expect(whatsappMessage('Sara Ali', 'Black wallet')).toBe("Hi, I'm Sara Ali from FindIt, about Black wallet.");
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
