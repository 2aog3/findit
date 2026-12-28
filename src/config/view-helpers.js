const lists = require('./lists');
const { PASSWORD_MIN_LENGTH: passwordMin } = require('./security');
const {
  findBuilding, campusLabel, roomPrefix, buildingLabel, buildingName, buildingDetail, spotLabel, spotOptionLabel,
  placeText,
} = require('./locations');

const { whatsappUrl, whatsappMessage } = require('../validators/phone.validator');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-05' → '5 Dec 2026' (string work, no time zone)
function formatDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const { toDisplayDate } = require('../validators/date.validator');

const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// stored E.164 number in international form: "+962 7 9123 4567"
function phoneDisplay(e164) {
  const { parsePhoneNumberFromString } = require('libphonenumber-js/max');
  return parsePhoneNumberFromString(e164)?.formatInternational() || e164;
}

// "Just now", "3 min ago", "Yesterday", then the date after a week. `now` is a parameter for tests.
function timeAgo(then, now = new Date()) {
  const seconds = Math.floor((now - new Date(then)) / 1000);
  // a clock slightly ahead of the database counts as just now
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  const date = new Date(then);
  const pad = (number) => String(number).padStart(2, '0');
  return formatDate(`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
}

// avatar letters: "SH" for Sara Haddad, "A" for a one-word name
function initials(user) {
  const letter = (word) => Array.from(String(word || '').trim())[0] || '';
  return (letter(user.first_name) + letter(user.last_name)).toUpperCase();
}

// bell badge: nothing at 0, "9+" above 9
function badgeText(count) {
  if (!count) return '';
  return count > 9 ? '9+' : String(count);
}

module.exports = {
  passwordMin, lists, formatDate, capitalize, findBuilding, campusLabel, roomPrefix, buildingLabel, buildingName, buildingDetail,
  spotLabel, spotOptionLabel, placeText, whatsappUrl, whatsappMessage, phoneDisplay, badgeText, toDisplayDate, timeAgo, initials,
};
