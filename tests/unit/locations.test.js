const { BUILDINGS, BUILDING_NAMES, CAFETERIA_NAME, SPOTS } = require('../../src/config/lists');
const {
  buildingLabel, spotLabel, spotOptionLabel, placeText,
} = require('../../src/config/locations');

test('building names are unique and fit the column', () => {
  expect(new Set(BUILDING_NAMES).size).toBe(BUILDING_NAMES.length);
  expect(Math.max(...BUILDING_NAMES.map((name) => name.length))).toBeLessThanOrEqual(50);
  expect(Math.max(...SPOTS.map((spot) => spot.length))).toBeLessThanOrEqual(30);
});

test('only the lettered buildings have rooms', () => {
  expect(BUILDINGS.map((building) => building.letter).filter(Boolean).join('')).toBe('ABCDEFGHLMS');
});

test('labels include the descriptions', () => {
  expect(buildingLabel('Building A')).toBe('Building A (Presidency, IT Center)');
  expect(buildingLabel('Building C')).toBe(`Building C (Labs, Classrooms, ${CAFETERIA_NAME})`);
  expect(buildingLabel('Clinic')).toBe('Clinic');
});

test('the cafeteria is named only in Buildings C and H', () => {
  expect(spotLabel('Building C', 'Cafeteria')).toBe(CAFETERIA_NAME);
  expect(spotLabel('Building H', 'Cafeteria')).toBe(CAFETERIA_NAME);
  expect(spotLabel('Bin Alameed Café', 'Cafeteria')).toBe('Cafeteria');
  expect(spotOptionLabel('Cafeteria')).toBe(`Cafeteria (${CAFETERIA_NAME} in C and H)`);
});

test('place text leaves out a missing room', () => {
  expect(placeText({ building: 'Building H', room: 'H204', spot: 'Corridor' }))
    .toBe('Building H · Room H204 · Corridor');
  expect(placeText({ building: 'Bus Station', room: null, spot: 'Bus' })).toBe('Bus Station · Bus');
});
