const { parsePhoneNumberFromString, getCountryCallingCode } = require('libphonenumber-js/max');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../config/phone-countries');

const COUNTRY_CODES = COUNTRIES.map((country) => country.code);

// A form field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// The number is typed without its country code: the dropdown says which country it is for.
// The stored value is E.164 ("+962791234567"), or null when the field is left empty,
// which is also how a user removes their number.
function validatePhone(body = {}) {
  const country = COUNTRY_CODES.includes(text(body.phone_country)) ? text(body.phone_country) : DEFAULT_COUNTRY;
  const input = text(body.phone);
  const values = { phone_country: country, phone: input };

  if (!input) return { values, phone: null, errors: [] };
  if (text(body.phone_country) && !COUNTRY_CODES.includes(text(body.phone_country))) {
    return { values, phone: null, errors: ['Choose a country from the list.'] };
  }
  // A "+" or "00" would let the number name a different country than the dropdown.
  if (/^(\+|00)/.test(input)) {
    return { values, phone: null, errors: ['Enter the number without the country code. Choose the country above.'] };
  }

  const parsed = parsePhoneNumberFromString(input, country);
  if (!parsed || !parsed.isValid() || parsed.countryCallingCode !== getCountryCallingCode(country)) {
    return { values, phone: null, errors: ['Enter a valid phone number for the chosen country.'] };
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
