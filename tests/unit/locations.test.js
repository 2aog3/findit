const {
  CAMPUSES, BUILDING_NAMES, CAFETERIA_NAME, JABAL_CAFETERIA_NAME, SPOTS,
} = require('../../src/config/lists');
const {
  roomPrefix, buildingLabel, spotLabel, spotOptionLabel, placeText,
} = require('../../src/config/locations');

const [main, jabal] = CAMPUSES;
const prefixes = (campus) => campus.buildings.map(roomPrefix);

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
    .toEqual(['Studio', 'Classroom', 'Courtyard', 'German Lounge', 'Cafeteria', 'Office', 'Restroom', 'Other']);
  expect(main.buildings.map((building) => building.name)).not.toContain('Jabal Amman Campus');
  expect(main.spots).not.toContain('Studio');
});

test('rooms start with the building letter, or SI in Jabal Amman', () => {
  expect(prefixes(main).filter(Boolean).join('')).toBe('ABCDEFGHLMS');
  expect(prefixes(jabal)).toEqual(['SI', 'SI', undefined, undefined]);
});

test('only the SI sections are shown as parts of SI', () => {
  expect(jabal.buildings.map((building) => buildingLabel(building.name))).toEqual(
    ['SI · Darat Othman Bdeir', 'SI · Darat Ibrahim Hashem', 'Beit Al Sabbagh', 'Other'],
  );
});

test('a section label is looked up by name', () => {
  expect(buildingLabel('Darat Ibrahim Hashem')).toBe('SI · Darat Ibrahim Hashem');
  expect(buildingLabel('Other')).toBe('Other');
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
  expect(spotOptionLabel('Cafeteria', main.name)).toBe(`Cafeteria (${CAFETERIA_NAME} in C and H)`);
});

test('the Jabal Amman cafeteria is in Darat Ibrahim Hashem', () => {
  const shown = `Cafeteria (${JABAL_CAFETERIA_NAME})`;
  expect(spotLabel('Darat Ibrahim Hashem', 'Cafeteria')).toBe(shown);
  expect(spotLabel('Beit Al Sabbagh', 'Cafeteria')).toBe('Cafeteria');
  expect(spotOptionLabel('Cafeteria', jabal.name)).toBe(shown);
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
  expect(placeText({
    campus: 'Jabal Amman Campus', building: 'Darat Ibrahim Hashem', room: 'SI005', spot: 'Cafeteria',
  })).toBe(`Jabal Amman · SI · Darat Ibrahim Hashem · Room SI005 · Cafeteria (${JABAL_CAFETERIA_NAME})`);
});
