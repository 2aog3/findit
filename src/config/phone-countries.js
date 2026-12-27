// Every country the phone library knows (GJU has many international students), Jordan first.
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

const COUNTRIES = [
  countries.find((country) => country.code === DEFAULT_COUNTRY),
  ...countries.filter((country) => country.code !== DEFAULT_COUNTRY),
];

module.exports = { COUNTRIES, DEFAULT_COUNTRY };
