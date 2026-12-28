const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
const { COUNTRIES, DEFAULT_COUNTRY } = require('../config/phone-countries');
const { z, asText, formErrors } = require('./schema');

const COUNTRY_CODES = COUNTRIES.map((country) => country.code);

const text = (value) => asText(value).trim();

// the library handles leading zeros, which some countries drop (Jordan) and others keep (Italy)
function parseNumber(input, country) {
  const parsed = parsePhoneNumberFromString(input, country);
  if (parsed?.isValid()) return parsed;
  // the library only knows "00" for the chosen country, so retry as "+"
  if (input.startsWith('00')) {
    const international = parsePhoneNumberFromString(`+${input.slice(2)}`, country);
    if (international?.isValid()) return international;
  }
  return null;
}

const COUNTRY_ERROR = 'Choose a country from the list.';
const NUMBER_ERROR = 'Enter a valid phone number for the chosen country, or start it with + and the country code.';

// report a wrong country alone, without a number error
const phoneSchema = z.object({
  phone_country: z.string().refine((value) => !value || COUNTRY_CODES.includes(value), COUNTRY_ERROR),
  phone: z.string(),
});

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

function splitPhone(e164) {
  const parsed = e164 ? parsePhoneNumberFromString(e164) : null;
  if (!parsed) return { phone_country: DEFAULT_COUNTRY, phone: '' };
  const country = COUNTRY_CODES.includes(parsed.country) ? parsed.country : DEFAULT_COUNTRY;
  return { phone_country: country, phone: parsed.formatNational() };
}

// built from stored digits and fully encoded, so a title can't add a parameter
// (encodeURIComponent misses ! ' ( ) *)
function whatsappUrl(e164, message = null) {
  if (!/^\+[1-9]\d{6,14}$/.test(e164 || '')) return null;
  const url = `https://wa.me/${e164.slice(1)}`;
  if (!message) return url;
  const text = encodeURIComponent(message).replace(/[!'()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${url}?text=${text}`;
}

// the item title stays as typed; only the words around it are translated
const MESSAGES = {
  en: (firstName, itemTitle) => `Hi, I'm ${firstName} from FindIt, about ${itemTitle}.`,
  ar: (firstName, itemTitle) => `مرحبا، أنا ${firstName} من FindIt، بخصوص ${itemTitle}.`,
};
const MESSAGE_LANGUAGES = Object.keys(MESSAGES);

function whatsappMessage(firstName, itemTitle, language = 'en') {
  // own properties only, so "__proto__" finds nothing
  return MESSAGES[Object.hasOwn(MESSAGES, language) ? language : 'en'](firstName, itemTitle);
}

const profileQuery = z.object({ edit: z.literal('1').transform(() => true).catch(false) });

module.exports = {
  profileQuery, validatePhone, splitPhone, whatsappUrl, whatsappMessage, MESSAGE_LANGUAGES,
};
