// Looks up campuses, buildings and rooms, and writes them for the screen.
const { CAMPUSES, CAFETERIA_NAME } = require('./lists');

const BUILDINGS = CAMPUSES.flatMap((campus) => campus.buildings);

const findCampus = (name) => CAMPUSES.find((campus) => campus.name === name);

function findBuilding(name, campus) {
  const buildings = campus ? findCampus(campus)?.buildings || [] : BUILDINGS;
  return buildings.find((building) => building.name === name);
}

const campusLabel = (name) => findCampus(name)?.label || name;

// the room prefix (a letter or SI), or null when the building has no numbered rooms
const roomPrefix = (building) => building?.letter || building?.code;

// "SI · Darat Ibrahim Hashem" for a Jabal Amman section, otherwise the plain name
function buildingName(name) {
  const code = findBuilding(name)?.code;
  return code ? `${code} · ${name}` : name;
}

// "Building L (Library)"
function buildingLabel(name) {
  const detail = findBuilding(name)?.detail;
  return detail ? `${name} (${detail})` : buildingName(name);
}

// just the bracket part of buildingLabel, e.g. "Library"
const buildingDetail = (name) => findBuilding(name)?.detail || '';

function spotLabel(building, spot) {
  if (spot !== 'Cafeteria') return spot;
  return findBuilding(building)?.cafeteria || spot;
}

// a dropdown can't know the building yet, so it names the campus's cafeterias
function spotOptionLabel(spot, campus) {
  if (spot !== 'Cafeteria') return spot;
  const withCafeteria = findCampus(campus).buildings.filter((building) => building.cafeteria);
  // no letter to add on Jabal Amman
  if (withCafeteria[0].code) return withCafeteria[0].cafeteria;
  const letters = withCafeteria.map((building) => building.letter);
  return `${spot} (${CAFETERIA_NAME} in ${letters.join(' and ')})`;
}

// "Building H · Room H204 · Corridor", or
// "Jabal Amman · SI · Beit Al Sabbagh · Studio"
function placeText({
  campus, building, spot, room,
}) {
  return [
    findCampus(campus)?.shortName, buildingName(building), room && `Room ${room}`,
    spotLabel(building, spot),
  ].filter(Boolean).join(' · ');
}

module.exports = {
  findCampus, findBuilding, campusLabel, roomPrefix, buildingLabel, buildingName, buildingDetail, spotLabel, spotOptionLabel,
  placeText,
};
