const {
  TYPES, STATUSES, CATEGORIES, COLORS, CAMPUS_NAMES, BUILDING_NAMES, SPOTS,
} = require('../config/lists');
const { findCampus, findBuilding, roomPrefix } = require('../config/locations');

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;
const EARLIEST_DATE = '2000-01-01';
// A building letter (Main Campus) or SI (Jabal Amman), then the floor and a
// 2-digit room: H202, D013, SI005.
const ROOM_PATTERN = /^(?:[A-Z]|SI)\d{3}$/;

// A field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function oneOf(list, value) {
  return list.includes(value) ? value : '';
}

// Today in the server's time zone, as YYYY-MM-DD.
function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// Rejects impossible dates such as 2026-02-30, which Date would roll into March.
function isRealDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// The room is optional. Returns what is wrong with it, or null.
function roomError(room, buildingName, campusName) {
  if (!room) return null;
  if (!ROOM_PATTERN.test(room)) return 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.';
  const building = findBuilding(buildingName, campusName);
  // Without a valid campus and building there is nothing to compare with.
  if (!building) return null;
  const prefix = roomPrefix(building);
  if (!prefix) return `${building.name} has no numbered rooms. Leave Room empty.`;
  // Everything before the 3 digits.
  if (room.slice(0, -3) !== prefix) return `Rooms in ${building.name} start with ${prefix}.`;
  return null;
}

// The item type is not checked here: it is chosen once, when the item is created.
function validateItem(body = {}) {
  const values = {
    title: text(body.title),
    category: text(body.category),
    color: text(body.color),
    campus: text(body.campus),
    building: text(body.building),
    spot: text(body.spot),
    room: text(body.room).toUpperCase(),
    event_date: text(body.event_date),
    // Browsers send line breaks as two characters; count them as one.
    description: text(body.description).replace(/\r\n/g, '\n'),
  };
  const errors = [];

  if (!values.title) errors.push('Enter a title.');
  else if (values.title.length > TITLE_MAX) errors.push(`Title must be ${TITLE_MAX} characters or fewer.`);

  if (!CATEGORIES.includes(values.category)) errors.push('Choose a category.');
  if (!COLORS.includes(values.color)) errors.push('Choose a color.');
  // The building and spot must belong to the chosen campus.
  const campus = findCampus(values.campus);
  if (!campus) errors.push('Choose a campus.');

  if (!BUILDING_NAMES.includes(values.building)) errors.push('Choose a building.');
  else if (campus && !findBuilding(values.building, campus.name)) {
    errors.push(`${values.building} is not on ${campus.name}.`);
  }

  if (!SPOTS.includes(values.spot)) errors.push('Choose a spot.');
  else if (campus && !campus.spots.includes(values.spot)) {
    errors.push(`${campus.name} has no "${values.spot}" spot.`);
  }

  const badRoom = roomError(values.room, values.building, campus?.name);
  if (badRoom) errors.push(badRoom);

  if (!isRealDate(values.event_date) || values.event_date < EARLIEST_DATE) {
    errors.push('Enter a valid date.');
  } else if (values.event_date > today()) {
    errors.push('The date cannot be in the future.');
  }

  if (!values.description) errors.push('Enter a description.');
  else if (values.description.length > DESCRIPTION_MAX) {
    errors.push(`Description must be ${DESCRIPTION_MAX} characters or fewer.`);
  }

  return { values, errors };
}

// Search filters come from the address bar. Anything unrecognized is ignored.
function parseSearch(query = {}) {
  const date = (value) => (isRealDate(text(value)) ? text(value) : '');
  const page = text(query.page);

  return {
    q: text(query.q).slice(0, 100),
    type: oneOf(TYPES, text(query.type)),
    category: oneOf(CATEGORIES, text(query.category)),
    color: oneOf(COLORS, text(query.color)),
    campus: oneOf(CAMPUS_NAMES, text(query.campus)),
    building: oneOf(BUILDING_NAMES, text(query.building)),
    spot: oneOf(SPOTS, text(query.spot)),
    room: ROOM_PATTERN.test(text(query.room).toUpperCase()) ? text(query.room).toUpperCase() : '',
    from: date(query.from),
    to: date(query.to),
    // Open items unless another status, or "any", is asked for.
    status: oneOf([...STATUSES, 'any'], text(query.status)) || 'open',
    page: /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1,
  };
}

module.exports = { validateItem, parseSearch, today, TITLE_MAX, DESCRIPTION_MAX };
