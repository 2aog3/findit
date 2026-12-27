const {
  TYPES, STATUSES, CATEGORIES, COLORS, CAMPUS_NAMES, BUILDING_NAMES, SPOTS,
} = require('../config/lists');
const { isRealDate, normalizeDate } = require('./date.validator');
const { findCampus, findBuilding, roomPrefix } = require('../config/locations');
const {
  z, asText, formErrors, pageSchema, searchText, choice,
} = require('./schema');

const TITLE_MAX = 120;
const DESCRIPTION_MAX = 2000;
const EARLIEST_DATE = '2000-01-01';
// building letter (Main Campus) or SI (Jabal Amman), floor, 2-digit room: H202, D013, SI005
const ROOM_PATTERN = /^(?:[A-Z]|SI)\d{3}$/;

const text = (value) => asText(value).trim();

function today() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// room is optional; returns the problem or null
function roomError(room, buildingName, campusName) {
  if (!room) return null;
  if (!ROOM_PATTERN.test(room)) return 'Room must be a building letter or SI, then 3 digits, such as H202 or SI202.';
  const building = findBuilding(buildingName, campusName);
  // nothing to compare without a valid campus and building
  if (!building) return null;
  const prefix = roomPrefix(building);
  if (!prefix) return `${building.name} has no numbered rooms. Leave Room empty.`;
  // everything before the 3 digits
  if (room.slice(0, -3) !== prefix) return `Rooms in ${building.name} start with ${prefix}.`;
  return null;
}

const oneOfList = (list, message) => z.string().refine((value) => list.includes(value), message);

// Built per request because building, spot and room depend on the chosen campus. Fields are in form order,
// which is the order messages show.
function itemSchema(values) {
  const campus = findCampus(values.campus);
  const roomMessage = roomError(values.room, values.building, campus?.name);

  return z.object({
    title: z.string()
      .min(1, 'Enter a title.')
      .max(TITLE_MAX, `Title must be ${TITLE_MAX} characters or fewer.`),
    category: oneOfList(CATEGORIES, 'Choose a category.'),
    color: oneOfList(COLORS, 'Choose a color.'),
    campus: z.string().refine(() => Boolean(campus), 'Choose a campus.'),
    // building and spot must belong to the campus
    building: oneOfList(BUILDING_NAMES, 'Choose a building.')
      .refine((value) => !campus || findBuilding(value, campus.name), `${values.building} is not on ${campus?.name}.`),
    spot: oneOfList(SPOTS, 'Choose a spot.')
      .refine((value) => !campus || campus.spots.includes(value), `${campus?.name} has no "${values.spot}" spot.`),
    room: z.string().refine(() => !roomMessage, roomMessage || ''),
    event_date: z.string()
      .refine((value) => isRealDate(value) && value >= EARLIEST_DATE, 'Enter a valid date, such as 25/12/2026.')
      .refine((value) => value <= today(), 'The date cannot be in the future.'),
    description: z.string()
      .min(1, 'Enter a description.')
      .max(DESCRIPTION_MAX, `Description must be ${DESCRIPTION_MAX} characters or fewer.`),
  });
}

// the type is chosen once, at creation, so it is not checked here
function validateItem(body = {}) {
  const values = {
    title: text(body.title),
    category: text(body.category),
    color: text(body.color),
    campus: text(body.campus),
    building: text(body.building),
    spot: text(body.spot),
    room: text(body.room).toUpperCase(),
    // ISO if real, else as typed so the form can show it again
    event_date: normalizeDate(body.event_date) || text(body.event_date),
    // browsers send a line break as two characters, count it as one
    description: text(body.description).replace(/\r\n/g, '\n'),
  };
  return { values, errors: formErrors(itemSchema(values), values) };
}

// search filters from the address; anything unrecognized is ignored
const searchSchema = z.object({
  q: searchText(100),
  type: choice(TYPES),
  category: choice(CATEGORIES),
  color: choice(COLORS),
  campus: choice(CAMPUS_NAMES),
  building: choice(BUILDING_NAMES),
  spot: choice(SPOTS),
  room: z.preprocess((value) => text(value).toUpperCase(), z.string().regex(ROOM_PATTERN)).catch(''),
  from: z.preprocess(normalizeDate, z.string()),
  to: z.preprocess(normalizeDate, z.string()),
  // open unless another status or "any" is asked for
  status: choice([...STATUSES, 'any'], 'open'),
  page: pageSchema,
});

const parseSearch = (query = {}) => searchSchema.parse(query);

// /items/new?type=found; anything else shows the lost form
const newItemQuery = z.object({ type: choice(TYPES, 'lost') });

// hidden type field of the report form, and the "remove photo" tick box
const createBody = z.object({ type: z.enum(TYPES) });
const removePhotoBody = z.object({ remove_photo: z.string().optional() });

module.exports = {
  validateItem, parseSearch, searchSchema, newItemQuery, createBody, removePhotoBody, today, TITLE_MAX, DESCRIPTION_MAX,
};
