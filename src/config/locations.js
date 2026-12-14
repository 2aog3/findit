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

// "Building L (Library)"
function buildingLabel(name) {
  const detail = findBuilding(name)?.detail;
  return detail ? `${name} (${detail})` : name;
}

function spotLabel(building, spot) {
  if (spot !== 'Cafeteria') return spot;
  return findBuilding(building)?.cafeteria || spot;
}

// The dropdowns cannot know which building is chosen, so they mention both.
function spotOptionLabel(spot) {
  if (spot !== 'Cafeteria') return spot;
  const letters = BUILDINGS.filter((building) => building.cafeteria).map((building) => building.letter);
  return `${spot} (${CAFETERIA_NAME} in ${letters.join(' and ')})`;
}

// "Building H · Room H204 · Corridor", or "Jabal Amman · Beit Al Sabbagh · Studio"
function placeText({
  campus, building, spot, room,
}) {
  return [findCampus(campus)?.shortName, building, room && `Room ${room}`, spotLabel(building, spot)]
    .filter(Boolean).join(' · ');
}

module.exports = {
  findCampus, findBuilding, campusLabel, buildingLabel, spotLabel, spotOptionLabel, placeText,
};
