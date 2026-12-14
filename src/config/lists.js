// The fixed lists used by the forms, the validator and the search filters.

// The only place the cafeteria brand is written. To rename it, change this line:
// items store the spot as "Cafeteria", so no data needs updating.
// (Provisional: the exact name is still to be confirmed.)
const CAFETERIA_NAME = 'Alee Cafeteria';

// GJU buildings. "name" is stored on an item; "detail" is only shown, so it can
// change freely. "letter" is the first character of the building's room numbers.
// "cafeteria" replaces the word "Cafeteria" for that building's cafeteria.
const BUILDINGS = [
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
  { name: 'Jabal Amman Campus' },
  { name: 'Other' },
];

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
  BUILDINGS,
  BUILDING_NAMES: BUILDINGS.map((building) => building.name),
  SPOTS: [
    'Classroom', 'Lab', 'Corridor', 'Cafeteria', 'Restroom', 'Auditorium',
    'Library hall', 'Office', 'Prayer room', 'Outdoor / yard', 'Parking', 'Bus', 'Other',
  ],
};
