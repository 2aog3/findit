const lists = require('./lists');
const {
  findBuilding, campusLabel, roomPrefix, buildingLabel, spotLabel, spotOptionLabel,
  placeText,
} = require('./locations');

const { whatsappUrl, whatsappMessage } = require('../validators/phone.validator');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-05' → '5 Dec 2026'. Works on the string, so no time zone is involved.
function formatDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const { toDisplayDate } = require('../validators/date.validator');

const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// "+962 7 9123 4567": the stored E.164 number, shown in international form.
function phoneDisplay(e164) {
  const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
  return parsePhoneNumberFromString(e164)?.formatInternational() || e164;
}

// The number on the navbar bell: nothing at 0, and "9+" above 9 so the badge stays small.
function badgeText(count) {
  if (!count) return '';
  return count > 9 ? '9+' : String(count);
}

// Available in every view.
module.exports = {
  lists, formatDate, capitalize, findBuilding, campusLabel, roomPrefix, buildingLabel,
  spotLabel, spotOptionLabel, placeText, whatsappUrl, whatsappMessage, phoneDisplay, badgeText, toDisplayDate,
};
