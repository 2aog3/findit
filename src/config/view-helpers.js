const lists = require('./lists');
const {
  findBuilding, campusLabel, roomPrefix, buildingLabel, spotLabel, spotOptionLabel,
  placeText,
} = require('./locations');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// '2026-12-05' → '5 Dec 2026'. Works on the string, so no time zone is involved.
function formatDate(value) {
  const [year, month, day] = value.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const capitalize = (word) => word.charAt(0).toUpperCase() + word.slice(1);

// Available in every view.
module.exports = {
  lists, formatDate, capitalize, findBuilding, campusLabel, roomPrefix, buildingLabel,
  spotLabel, spotOptionLabel, placeText,
};
