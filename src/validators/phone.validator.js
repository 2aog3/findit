const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../config/phone-countries');
const { z, asText, formErrors } = require('./schema');

const COUNTRY_CODES = COUNTRIES.map((country) => country.code);

const text = (value) => asText(value).trim();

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

const COUNTRY_ERROR = 'Choose a country from the list.';
const NUMBER_ERROR = 'Enter a valid phone number for the chosen country, or start it with + and the country code.';

// The country is checked first: a wrong country is reported on its own, without the number.
const phoneSchema = z.object({
  phone_country: z.string().refine((value) => !value || COUNTRY_CODES.includes(value), COUNTRY_ERROR),
  phone: z.string(),
});

// The stored value is E.164 ("+962791234567"), or null when the field is left empty,
// which is also how a user removes their number.
function validatePhone(body = {}) {
  const chosen = text(body.phone_country);
  const country = COUNTRY_CODES.includes(chosen) ? chosen : DEFAULT_COUNTRY;
  const input = text(body.phone);
  const values = { phone_country: country, phone: input };

  if (!input) return { values, phone: null, errors: [] };
  const errors = formErrors(phoneSchema, { phone_country: chosen, phone: input });
  if (errors.length > 0) return { values, phone: null, errors };

  const parsed = parseNumber(input, country);
  if (!parsed) return { values, phone: null, errors: [NUMBER_ERROR] };
  return { values, phone: parsed.number, errors: [] };
}

// For filling the form again: the stored E.164 number back into country and local digits.
function splitPhone(e164) {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : null;
  if (!parsed) return { phone_country: DEFAULT_COUNTRY, phone: '' };
  const country = COUNTRY_CODES.includes(parsed.country) ? parsed.country : DEFAULT_COUNTRY;
  return { phone_country: country, phone: parsed.formatNational() };
}

// "https://wa.me/962791234567", or with a message that is typed into the chat box for the
// sender to read and send: "...?text=Hi%2C%20I%27m...". The number is built from the stored
// digits only, and the message is percent-encoded, so nothing typed by a user (a name or an
// item title) can add a parameter or change the address. encodeURIComponent leaves ! ' ( ) *
// as they are, so those are encoded too.
function whatsappUrl(e164, message = null) {
  if (!/^\+[1-9]\d{6,14}$/.test(e164 || '')) return null;
  const url = `https://wa.me/${e164.slice(1)}`;
  if (!message) return url;
  const text = encodeURIComponent(message).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${url}?text=${text}`;
}

// What the chat starts with, in English or Arabic. `firstName` is the first name of the
// person clicking (a first name is enough in a chat), `itemTitle` the item they are talking
// about, kept exactly as its reporter typed it, whatever its language. Only the words around
// them are translated. English is the default.
const MESSAGES = {
  en: (firstName, itemTitle) => `Hi, I'm ${firstName} from FindIt, about ${itemTitle}.`,
  ar: (firstName, itemTitle) => `مرحبا، أنا ${firstName} من FindIt، بخصوص ${itemTitle}.`,
};
const MESSAGE_LANGUAGES = Object.keys(MESSAGES);

function whatsappMessage(firstName, itemTitle, language = 'en') {
  // Own properties only: a language such as "__proto__" must not find anything.
  return MESSAGES[Object.hasOwn(MESSAGES, language) ? language : 'en'](firstName, itemTitle);
}

// /profile?edit=1 opens the phone form.
const profileQuery = z.object({ edit: z.literal('1').transform(() => true).catch(false) });

module.exports = {
  profileQuery, validatePhone, splitPhone, whatsappUrl, whatsappMessage, MESSAGE_LANGUAGES,
};
