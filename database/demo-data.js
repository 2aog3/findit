// Demo items for "npm run db:demo". The titles and descriptions are our own
// wording and hold no personal details. "photo" names a file in
// seed-data/whatsapp/, which is git-ignored: the photos are never committed.
const item = (type, title, category, color, building, spot, room, date, description, photo) => ({
  type, title, category, color, campus: 'Main Campus', building, spot, room,
  event_date: date, description, photo,
});

// Made up, without photos, so that the second campus is not empty in a demo.
const jabal = (type, title, category, color, building, spot, date, description, room = null) => ({
  ...item(type, title, category, color, building, spot, room, date, description, null),
  campus: 'Jabal Amman Campus',
});

// Made up, without photos: lost reports that match the real found items above, so that
// matching can be shown. Each belongs to a different demo student than its found item.
const lostMatch = (title, category, color, building, spot, room, date, description) => (
  item('lost', title, category, color, building, spot, room, date, description, null)
);

module.exports = [
  item('found', 'Silver charm bracelet', 'Accessories', 'Silver', 'Outdoor Areas', 'Outdoor / yard', null,
    '2026-04-29', 'Found under a bench near the GJU sign.', '00003077-PHOTO-2026-04-29-09-58-17.jpg'),
  item('found', 'White charger with cable', 'Electronics', 'White', 'Building H', 'Corridor', null,
    '2026-05-18', 'A plug and Lightning cable left on the stairs.', '00003164-PHOTO-2026-05-18-11-44-04.jpg'),
  item('found', 'Black calculator', 'Electronics', 'Black', 'Building L', 'Outdoor / yard', null,
    '2026-06-09', 'Left on a bench outside.', '00003216-PHOTO-2026-06-09-15-55-51.jpg'),
  item('found', 'Spiral notebook', 'Books & Stationery', 'Multicolor', 'Building D', 'Prayer room', null,
    '2026-11-02', 'A notebook with flowers on the cover. It looks like German course notes.', '00003500-PHOTO-2026-11-02-16-12-00.jpg'),
  item('found', 'Ford car key', 'Keys', 'Black', 'Building C', 'Prayer room', 'C125',
    '2026-10-19', 'A smart key with a strap, found by the prayer room.', '00003462-PHOTO-2026-10-19-16-26-02.jpg'),
  item('found', 'Kia car key', 'Keys', 'Black', 'Building D', 'Classroom', 'D013',
    '2026-11-01', 'A smart key left on a desk.', '00003490-PHOTO-2026-11-01-13-02-17.jpg'),
  item('found', 'Earbud in charging case', 'Electronics', 'White', 'Bus Station', 'Bus', null,
    '2026-05-14', 'Found on a bus seat. The case has only one earbud.', '00003145-PHOTO-2026-05-14-16-17-44.jpg'),
  item('found', 'Tablet in black cover', 'Electronics', 'Black', 'Building H', 'Parking', null,
    '2026-11-02', 'Found near the parking by Building H.', '00003501-PHOTO-2026-11-02-16-31-35.jpg'),
  item('found', 'Gold chain ring', 'Accessories', 'Gold', 'Building B', 'Restroom', null,
    '2026-04-29', 'Found by a sink on the third floor.', '00003078-PHOTO-2026-04-29-10-05-07.jpg'),
  item('found', 'Thin-frame glasses', 'Accessories', 'Black', 'Building L', 'Restroom', null,
    '2026-04-09', 'Left on the sink counter.', '00003018-PHOTO-2026-04-10-23-59-39.jpg'),
  item('lost', 'Small hoop earring', 'Accessories', 'Silver', 'Building H', 'Other', null,
    '2026-07-27', 'One silver-colored hoop earring.', '00003274-PHOTO-2026-07-27-13-29-02.jpg'),
  item('lost', 'Stylus pen', 'Electronics', 'White', 'Building L', 'Other', null,
    '2026-05-12', 'A white stylus for a tablet. The photo shows its box.', '00003134-PHOTO-2026-05-12-18-33-32.jpg'),
  item('lost', 'Gold-frame glasses', 'Accessories', 'Gold', 'Building C', 'Other', null,
    '2026-08-06', 'Thin gold frame with angled lenses.', '00003297-PHOTO-2026-08-09-13-54-56.jpg'),
  item('lost', 'Heart-shaped earring', 'Accessories', 'Gold', 'Other', 'Other', null,
    '2026-05-12', 'A small gold earring in the shape of a heart.', '00003135-PHOTO-2026-05-12-21-06-32.jpg'),
  // New items go at the end: the order decides which demo user owns each one.
  jabal('found', 'Green sketchbook', 'Books & Stationery', 'Green', 'Darat Othman Bdeir', 'Studio',
    '2026-11-24', 'Left on a drawing table after a studio session.'),
  jabal('lost', 'Gray scarf', 'Clothing', 'Gray', 'Beit Al Sabbagh', 'German Lounge',
    '2026-12-01', 'A plain knitted scarf.'),
  // Made up, to show matching. The order decides the owner, and none owns its match.
  lostMatch('Kia key with a red strap', 'Keys', 'Black', 'Building D', 'Classroom', 'D013',
    '2026-11-02', 'My Kia smart key, probably left on a desk in the D013 classroom.'),
  lostMatch('Black scientific calculator', 'Electronics', 'Black', 'Building L', 'Outdoor / yard', null,
    '2026-06-09', 'Lost it near the library. It has a scratch on the cover.'),
  lostMatch('White phone charger', 'Electronics', 'White', 'Building H', 'Corridor', null,
    '2026-05-18', 'A white plug with a Lightning cable, left near the stairs.'),
  lostMatch('Silver bracelet with charms', 'Accessories', 'Silver', 'Outdoor Areas', 'Outdoor / yard', null,
    '2026-04-30', 'Lost on campus near the main sign.'),
  lostMatch('Black tablet', 'Electronics', 'Black', 'Building L', 'Library hall', null,
    '2026-11-03', 'A tablet in a black cover, lost somewhere around the library.'),
  jabal('found', 'Black folding umbrella', 'Accessories', 'Black', 'Darat Othman Bdeir', 'Classroom',
    '2026-12-10', 'Left under a desk in a classroom.', 'SI202'),
  jabal('lost', 'Black umbrella', 'Accessories', 'Black', 'Darat Ibrahim Hashem', 'Classroom',
    '2026-12-11', 'A folding umbrella. The classroom was on the second floor.', 'SI202'),
];
