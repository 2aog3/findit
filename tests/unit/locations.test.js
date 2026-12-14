const {
  CAMPUSES, BUILDING_NAMES, CAFETERIA_NAME, SPOTS,
} = require('../../src/config/lists');
const {
  buildingLabel, spotLabel, spotOptionLabel, placeText,
} = require('../../src/config/locations');

const [main, jabal] = CAMPUSES;
const letters = (campus) => campus.buildings.map((building) => building.letter).filter(Boolean).join('');

test('names are unique on each campus and fit the columns', () => {
  CAMPUSES.forEach((campus) => {
    const names = campus.buildings.map((building) => building.name);
    expect(new Set(names).size).toBe(names.length);
    expect(campus.name.length).toBeLessThanOrEqual(30);
  });
  expect(Math.max(...BUILDING_NAMES.map((name) => name.length))).toBeLessThanOrEqual(50);
  expect(Math.max(...SPOTS.map((spot) => spot.length))).toBeLessThanOrEqual(30);
});

test('each campus has its own buildings and spots', () => {
  expect(jabal.buildings.map((building) => building.name))
    .toEqual(['Darat Othman Bdeir', 'Darat Ibrahim Hashem', 'Beit Al Sabbagh', 'Other']);
  expect(jabal.spots)
    .toEqual(['Studio', 'Classroom', 'Courtyard', 'German Lounge', 'Office', 'Restroom', 'Other']);
  expect(main.buildings.map((building) => building.name)).not.toContain('Jabal Amman Campus');
  expect(main.spots).not.toContain('Studio');
});

test('only lettered Main Campus buildings have rooms', () => {
  expect(letters(main)).toBe('ABCDEFGHLMS');
  expect(letters(jabal)).toBe('');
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

test('Jabal Amman places name the campus', () => {
  expect(placeText({
    campus: 'Jabal Amman Campus', building: 'Beit Al Sabbagh', room: null, spot: 'Studio',
  })).toBe('Jabal Amman · Beit Al Sabbagh · Studio');
});
