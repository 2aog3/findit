// The countries offered next to the WhatsApp number field. GJU has many international
// students, so every country the phone library knows is listed. Jordan comes first.
const { getCountries, getCountryCallingCode } = require('libphonenumber-js/max');

const DEFAULT_COUNTRY = 'JO';
const names = new Intl.DisplayNames(['en'], { type: 'region' });

const countries = getCountries()
  .map((code) => ({
    code,
    callingCode: getCountryCallingCode(code),
    label: `${names.of(code)} (+${getCountryCallingCode(code)})`,
    name: names.of(code),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

// Jordan first, then the rest alphabetically.
const COUNTRIES = [
  countries.find((country) => country.code === DEFAULT_COUNTRY),
  ...countries.filter((country) => country.code !== DEFAULT_COUNTRY),
];

module.exports = { COUNTRIES, DEFAULT_COUNTRY };
