// How a campus, building, spot and room are looked up and written on screen.
const { CAMPUSES, CAFETERIA_NAME } = require('./lists');

const BUILDINGS = CAMPUSES.flatMap((campus) => campus.buildings);

const findCampus = (name) => CAMPUSES.find((campus) => campus.name === name);

// The first building with this name, on one campus or on any.
function findBuilding(name, campus) {
  const buildings = campus ? findCampus(campus)?.buildings || [] : BUILDINGS;
  return buildings.find((building) => building.name === name);
}

const campusLabel = (name) => findCampus(name)?.label || name;

// What a building's room numbers start with, if it has numbered rooms.
const roomPrefix = (building) => building?.letter || building?.code;

// "SI · Beit Al Sabbagh" for a Jabal Amman section, otherwise just the name.
function buildingName(name) {
  const code = findBuilding(name)?.code;
  return code ? `${code} · ${name}` : name;
}

// "Building L (Library)"
function buildingLabel(name) {
  const detail = findBuilding(name)?.detail;
  return detail ? `${name} (${detail})` : buildingName(name);
}

// The part in brackets of buildingLabel, for showing on its own line: "Library".
const buildingDetail = (name) => findBuilding(name)?.detail || '';

function spotLabel(building, spot) {
  if (spot !== 'Cafeteria') return spot;
  return findBuilding(building)?.cafeteria || spot;
}

// The dropdowns cannot know which building is chosen, so they name the
// campus's cafeterias.
function spotOptionLabel(spot, campus) {
  if (spot !== 'Cafeteria') return spot;
  const withCafeteria = findCampus(campus).buildings.filter((building) => building.cafeteria);
  // Jabal Amman has one building, so there is no letter to add.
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
