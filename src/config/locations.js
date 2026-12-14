// How a building, spot and room are written on screen.
const { BUILDINGS, CAFETERIA_NAME } = require('./lists');

const findBuilding = (name) => BUILDINGS.find((building) => building.name === name);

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

// "Building H · Room H204 · Corridor"
function placeText({ building, spot, room }) {
  return [building, room && `Room ${room}`, spotLabel(building, spot)].filter(Boolean).join(' · ');
}

module.exports = { findBuilding, buildingLabel, spotLabel, spotOptionLabel, placeText };
