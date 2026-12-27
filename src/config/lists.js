// Fixed lists for the forms, validators and search filters.

// Cafeteria names live here only. Items store the spot as "Cafeteria", so renaming needs no data change.
const CAFETERIA_NAME = 'Mensa by Alee';
const JABAL_CAFETERIA_NAME = "Dar Ni'meh";

// Main Campus buildings. "name" is stored, "detail" is only shown. "letter" starts the room numbers
// (H202 = Building H, floor 2, room 02; ground floor is 0, as in D013). "cafeteria" replaces
// the word "Cafeteria" for that building.
const MAIN_BUILDINGS = [
  { name: 'Building A', detail: 'Presidency, IT Center', letter: 'A' },
  { name: 'Building B', letter: 'B' },
  { name: 'Building C', detail: `Labs, Classrooms, ${CAFETERIA_NAME}`, letter: 'C', cafeteria: CAFETERIA_NAME },
  { name: 'Building D', letter: 'D' },
  { name: 'Building E', letter: 'E' },
  { name: 'Building F', detail: 'International Affairs, Activity Hall', letter: 'F' },
  { name: 'Building G', detail: 'TRIP', letter: 'G' },
  { name: 'Building H', detail: `Basic Sciences & Humanities, Auditorium, ${CAFETERIA_NAME}`, letter: 'H', cafeteria: CAFETERIA_NAME },
  { name: 'Building L', detail: 'Library', letter: 'L' },
  { name: 'Building M', detail: 'SEEIT, Applied Medical Sciences, Nursing', letter: 'M' },
  { name: 'Building S', letter: 'S' },
  { name: 'Sports Hall', detail: 'Student Affairs, Gym' },
  { name: 'Cairo Bank Building' },
  { name: 'Bin Alameed Café' },
  { name: 'Clinic' },
  { name: 'Nursery' },
  { name: 'Civil Engineering Labs' },
  { name: 'North Student Parking' },
  { name: 'South Student Parking' },
  { name: 'Bus Station' },
  { name: 'Campus Gates' },
  { name: 'Outdoor Areas' },
  { name: 'Other' },
];

// Jabal Amman: the main building "SI" is split into named sections, and Beit Al Sabbagh faces it.
// "code" goes before an SI section name and starts its rooms (SI202). Either section can have any SI room.
const inSI = (name, extra) => ({ name, code: 'SI', ...extra });

// "shortName" goes in front of the place on item cards; Main Campus needs none.
const CAMPUSES = [
  {
    name: 'Main Campus',
    label: 'Main Campus (Mushaqar)',
    buildings: MAIN_BUILDINGS,
    spots: [
      'Classroom', 'Lab', 'Corridor', 'Cafeteria', 'Restroom', 'Auditorium',
      'Library hall', 'Office', 'Prayer room', 'Outdoor / yard', 'Parking', 'Bus', 'Other',
    ],
  },
  {
    name: 'Jabal Amman Campus',
    label: 'Jabal Amman Campus',
    shortName: 'Jabal Amman',
    buildings: [
      inSI('Darat Othman Bdeir'),
      inSI('Darat Ibrahim Hashem', { cafeteria: `Cafeteria (${JABAL_CAFETERIA_NAME})` }),
      { name: 'Beit Al Sabbagh' },
      { name: 'Other' },
    ],
    spots: ['Studio', 'Classroom', 'Courtyard', 'German Lounge', 'Cafeteria', 'Office', 'Restroom', 'Other'],
  },
];

// each value once, for the search filters
const unique = (values) => [...new Set(values)];

module.exports = {
  TYPES: ['lost', 'found'],
  STATUSES: ['open', 'claimed', 'returned'],
  CATEGORIES: [
    'Electronics', 'ID & Cards', 'Keys', 'Bags', 'Books & Stationery',
    'Clothing', 'Accessories', 'Other',
  ],
  COLORS: [
    'Black', 'White', 'Gray', 'Blue', 'Red', 'Green', 'Yellow', 'Brown',
    'Gold', 'Silver', 'Pink', 'Multicolor', 'Other',
  ],
  CAFETERIA_NAME,
  JABAL_CAFETERIA_NAME,
  CAMPUSES,
  CAMPUS_NAMES: CAMPUSES.map((campus) => campus.name),
  BUILDING_NAMES: unique(CAMPUSES.flatMap((campus) => campus.buildings.map((building) => building.name))),
  SPOTS: unique(CAMPUSES.flatMap((campus) => campus.spots)),
};
