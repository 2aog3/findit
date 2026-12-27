const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../config/phone-countries');
const { z, asText, formErrors } = require('./schema');

const COUNTRY_CODES = COUNTRIES.map((country) => country.code);

const text = (value) => asText(value).trim();

// What was typed for the chosen country, as E.164. The library drops a national leading 0 where the country has one
// (07... Jordan), keeps it where needed (06... Italy), ignores spaces, dashes and brackets, and accepts "+962..." or "00962...".
function parseNumber(input, country) {
  const parsed = parsePhoneNumberFromString(input, country);
  if (parsed?.isValid()) return parsed;
  // "00" is the dialing prefix abroad, but the library knows it only for the chosen country, so retry as "+"
  if (input.startsWith('00')) {
    const international = parsePhoneNumberFromString(`+${input.slice(2)}`, country);
    if (international?.isValid()) return international;
  }
  return null;
}

const COUNTRY_ERROR = 'Choose a country from the list.';
const NUMBER_ERROR = 'Enter a valid phone number for the chosen country, or start it with + and the country code.';

// a wrong country is reported alone, without the number
const phoneSchema = z.object({
  phone_country: z.string().refine((value) => !value || COUNTRY_CODES.includes(value), COUNTRY_ERROR),
  phone: z.string(),
});

// stored value is E.164 ("+962791234567"), or null when left empty (also how a number is removed)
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

// stored E.164 back into country and local digits, to refill the form
function splitPhone(e164) {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : null;
  if (!parsed) return { phone_country: DEFAULT_COUNTRY, phone: '' };
  const country = COUNTRY_CODES.includes(parsed.country) ? parsed.country : DEFAULT_COUNTRY;
  return { phone_country: country, phone: parsed.formatNational() };
}

// "https://wa.me/962791234567", optionally with ?text=. The number comes from the stored digits only and the message is
// percent-encoded, so a name or item title cannot add a parameter. encodeURIComponent leaves ! ' ( ) * alone, so those are encoded too.
function whatsappUrl(e164, message = null) {
  if (!/^\+[1-9]\d{6,14}$/.test(e164 || '')) return null;
  const url = `https://wa.me/${e164.slice(1)}`;
  if (!message) return url;
  const text = encodeURIComponent(message).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${url}?text=${text}`;
}

// First chat message, English or Arabic. `firstName` is the person clicking, `itemTitle` stays exactly as typed
// (any language); only the words around them are translated.
const MESSAGES = {
  en: (firstName, itemTitle) => `Hi, I'm ${firstName} from FindIt, about ${itemTitle}.`,
  ar: (firstName, itemTitle) => `مرحبا، أنا ${firstName} من FindIt، بخصوص ${itemTitle}.`,
};
const MESSAGE_LANGUAGES = Object.keys(MESSAGES);

function whatsappMessage(firstName, itemTitle, language = 'en') {
  // own properties only: "__proto__" must find nothing
  return MESSAGES[Object.hasOwn(MESSAGES, language) ? language : 'en'](firstName, itemTitle);
}

// /profile?edit=1 opens the phone form
const profileQuery = z.object({ edit: z.literal('1').transform(() => true).catch(false) });

module.exports = {
  profileQuery, validatePhone, splitPhone, whatsappUrl, whatsappMessage, MESSAGE_LANGUAGES,
};
