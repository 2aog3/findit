const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../config/phone-countries');

const COUNTRY_CODES = COUNTRIES.map((country) => country.code);

// A form field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Reads what a student typed for the chosen country and returns it in E.164.
// The library does the work: it removes a national leading 0 where the country has one
// (07... in Jordan) and keeps it where the country needs it (06... in Italy), and it
// ignores spaces, dashes and brackets. The number may also start with its own country
// code, as "+962..." or "00962...".
function parseNumber(input, country) {
  const parsed = parsePhoneNumberFromString(input, country);
  if (parsed?.isValid()) return parsed;
  // "00" is the usual way to dial abroad, but each country has its own prefix, so the
  // library only knows it for the chosen country. Try it as a "+" instead.
  if (input.startsWith('00')) {
    const international = parsePhoneNumberFromString(`+${input.slice(2)}`, country);
    if (international?.isValid()) return international;
  }
  return null;
}

// The stored value is E.164 ("+962791234567"), or null when the field is left empty,
// which is also how a user removes their number.
function validatePhone(body = {}) {
  const chosen = text(body.phone_country);
  const country = COUNTRY_CODES.includes(chosen) ? chosen : DEFAULT_COUNTRY;
  const input = text(body.phone);
  const values = { phone_country: country, phone: input };

  if (!input) return { values, phone: null, errors: [] };
  if (chosen && !COUNTRY_CODES.includes(chosen)) {
    return { values, phone: null, errors: ['Choose a country from the list.'] };
  }

  const parsed = parseNumber(input, country);
  if (!parsed) {
    return {
      values,
      phone: null,
      errors: ['Enter a valid phone number for the chosen country, or start it with + and the country code.'],
    };
  }
  return { values, phone: parsed.number, errors: [] };
}

// For filling the form again: the stored E.164 number back into country and local digits.
function splitPhone(e164) {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : null;
  if (!parsed) return { phone_country: DEFAULT_COUNTRY, phone: '' };
  const country = COUNTRY_CODES.includes(parsed.country) ? parsed.country : DEFAULT_COUNTRY;
  return { phone_country: country, phone: parsed.formatNational() };
}

// "https://wa.me/962791234567". Built from the stored number only, and only digits
// are kept, so nothing a user typed can change the address.
function whatsappUrl(e164) {
  return /^\+[1-9]\d{6,14}$/.test(e164 || '') ? `https://wa.me/${e164.slice(1)}` : null;
}

module.exports = { validatePhone, splitPhone, whatsappUrl };
