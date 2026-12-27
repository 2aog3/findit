// The made-up part of the demo data: five students and an admin, forty items spread over the last
// three months, claims in every state, matching pairs and suspicious reports. All of it is invented:
// no real person, photo or phone number. Dates are given as "ago" (days before the day the demo is
// loaded), so the site always looks as if it has been used for about three months.
//
// Students are numbered 0 to 4 and are referred to by that number. The loader derives the
// notifications from this story, so a notification always matches a claim or a pair here.

const MAIN = 'Main Campus';
const JABAL = 'Jabal Amman Campus';

// Layla, Omar, Rana, Yousef and Dana. The phone numbers are fake: +962 79 0000 01xx is not assigned.
const students = [
  { first_name: 'Layla', last_name: 'Haddad', email: 'demo1@findit.local', phone: '+962790000101' },
  { first_name: 'Omar', last_name: 'Nasser', email: 'demo2@findit.local', phone: '+962790000102' },
  { first_name: 'Rana', last_name: 'Khoury', email: 'demo3@findit.local', phone: '+962790000103' },
  // No number: the contact box then shows only the email.
  { first_name: 'Yousef', last_name: 'Mansour', email: 'demo4@findit.local', phone: null },
  { first_name: 'Dana', last_name: 'Tarawneh', email: 'demo5@findit.local', phone: '+962790000105' },
];
const admin = { first_name: 'Demo', last_name: 'Admin', email: 'demo.admin@findit.local' };

// item(key, owner, type, title, category, color, campus, building, spot, room, ago, description, status)
const item = (key, owner, type, title, category, color, campus, building, spot, room, ago, description, status = 'open') => ({
  key, owner, type, title, category, color, campus, building, spot, room, ago, description, status,
});

const items = [
  // --- Eight lost and found pairs that match (score 60 or more). Both are still open. ---
  item('lostPhone', 0, 'lost', 'Black Samsung phone', 'Electronics', 'Black', MAIN, 'Building H', 'Corridor', 'H204', 3,
    'Lost on my way to a lecture. Black case with a small crack in one corner.'),
  item('foundPhone', 1, 'found', 'Black phone with a cracked corner', 'Electronics', 'Black', MAIN, 'Building H', 'Corridor', 'H206', 2,
    'Found on the floor outside a classroom. It is locked and has a black case.'),
  item('lostBackpack', 2, 'lost', 'Blue backpack', 'Bags', 'Blue', MAIN, 'Building C', 'Cafeteria', null, 6,
    'Left next to a table. It has a laptop and some notebooks in it.'),
  item('foundBackpack', 3, 'found', 'Blue backpack with a red keychain', 'Bags', 'Blue', MAIN, 'Building C', 'Cafeteria', null, 5,
    'Found next to a table. I gave it to the cafeteria staff and can bring it back.'),
  item('lostCharger', 4, 'lost', 'Silver laptop charger', 'Electronics', 'Silver', MAIN, 'Building C', 'Lab', null, 9,
    'Left plugged in at a lab desk. A silver plug with a long cable.'),
  item('foundCharger', 0, 'found', 'Laptop charger with a long cable', 'Electronics', 'Silver', MAIN, 'Building C', 'Lab', null, 8,
    'Found at a lab desk after a class. The cable is wrapped around the plug.'),
  item('lostGlasses', 1, 'lost', 'Prescription glasses', 'Accessories', 'Black', JABAL, 'Beit Al Sabbagh', 'Studio', null, 4,
    'Thin black frame. I think I left them on a drawing table.'),
  item('foundGlasses', 2, 'found', 'Black-frame glasses', 'Accessories', 'Black', JABAL, 'Beit Al Sabbagh', 'Studio', null, 3,
    'Found on a table in the studio. They are in a gray soft case.'),
  item('lostHolder', 3, 'lost', 'Brown card holder', 'ID & Cards', 'Brown', MAIN, 'Building L', 'Library hall', null, 7,
    'A small brown leather holder. Lost near the study tables.'),
  item('foundHolder', 4, 'found', 'Leather card holder', 'ID & Cards', 'Brown', MAIN, 'Building L', 'Library hall', null, 6,
    'Found on a table in the library. It is empty.'),
  item('lostHoodie', 0, 'lost', 'Gray hoodie', 'Clothing', 'Gray', MAIN, 'Building D', 'Classroom', 'D013', 13,
    'Left on the back of a chair. Plain gray, size M.'),
  item('foundHoodie', 2, 'found', 'Gray zip-up hoodie', 'Clothing', 'Gray', MAIN, 'Building D', 'Classroom', 'D013', 12,
    'Found on a chair after the evening class.'),
  item('lostUsb', 4, 'lost', 'Blue USB flash drive', 'Electronics', 'Blue', MAIN, 'Building M', 'Lab', null, 15,
    'It holds my project files. A blue stick with a cap.'),
  item('foundUsb', 3, 'found', 'USB stick on a lanyard', 'Electronics', 'Blue', MAIN, 'Building M', 'Lab', null, 14,
    'Found plugged into a lab computer. A blue stick on a short lanyard.'),
  item('lostSketch', 2, 'lost', 'Sketchbook with a green cover', 'Books & Stationery', 'Green', JABAL, 'Darat Othman Bdeir', 'Studio', null, 20,
    'A5 sketchbook with a green cover and my sketches inside.'),
  item('foundSketch', 1, 'found', 'Green hardcover sketchbook', 'Books & Stationery', 'Green', JABAL, 'Darat Othman Bdeir', 'Studio', null, 19,
    'Found on a drawing table. It is full of architecture sketches.'),

  // --- Open items without a match. Some have claims waiting for the finder. ---
  item('watch', 3, 'found', 'Casio watch', 'Accessories', 'Silver', MAIN, 'Building B', 'Restroom', null, 12,
    'Found on the sink counter on the third floor.'),
  item('wallet', 2, 'found', 'Black wallet', 'Accessories', 'Black', MAIN, 'Building E', 'Corridor', null, 14,
    'Found on a bench in the corridor. I did not open it.'),
  item('chem', 1, 'lost', 'Chemistry textbook', 'Books & Stationery', 'Multicolor', MAIN, 'Building C', 'Classroom', null, 20,
    'The cover has a colorful molecule picture. My name is not written inside.'),
  item('earbuds', 2, 'lost', 'Wireless earbuds', 'Electronics', 'White', MAIN, 'Building G', 'Lab', null, 24,
    'White earbuds in a small white case, lost after a lab session.'),
  item('bracelet', 4, 'found', 'Gold bracelet', 'Accessories', 'Gold', JABAL, 'Darat Ibrahim Hashem', 'Cafeteria', null, 18,
    'Found on a table in the cafeteria courtyard.'),
  item('yellowHoodie', 0, 'found', 'Yellow hoodie', 'Clothing', 'Yellow', MAIN, 'Building S', 'Corridor', null, 30,
    'Bright yellow hoodie, found hanging on a railing.'),
  item('pencil', 4, 'lost', 'Pink pencil case', 'Books & Stationery', 'Pink', MAIN, 'Building F', 'Auditorium', null, 15,
    'A pink zip case with pens and a ruler inside.'),
  item('beanie', 3, 'lost', 'Knitted beanie', 'Clothing', 'Black', JABAL, 'Beit Al Sabbagh', 'German Lounge', null, 25,
    'A black knitted hat, lost in the lounge after a German class.'),

  // --- Found items with an approved claim, not handed over yet (status claimed). ---
  item('toyotaKey', 1, 'found', 'Toyota car key', 'Keys', 'Black', MAIN, 'Building D', 'Parking', null, 10,
    'A black car key with a leather strap, found on the ground.', 'claimed'),
  item('silverRing', 2, 'found', 'Silver ring', 'Accessories', 'Silver', MAIN, 'Building B', 'Restroom', null, 13,
    'A plain silver ring, found next to a sink.', 'claimed'),
  item('umbrella', 4, 'found', 'Folding umbrella', 'Accessories', 'Black', JABAL, 'Darat Othman Bdeir', 'Classroom', 'SI202', 16,
    'Left under a desk after a class on the second floor.', 'claimed'),
  item('sleeve', 0, 'found', 'Brown laptop sleeve', 'Bags', 'Brown', MAIN, 'Building L', 'Library hall', null, 17,
    'A padded brown sleeve for a 14 inch laptop. Empty.', 'claimed'),
  item('earbudCase', 3, 'found', 'White earbud case', 'Electronics', 'White', MAIN, 'Building C', 'Corridor', null, 21,
    'A small white charging case with one earbud inside.', 'claimed'),
  item('cable', 1, 'found', 'Blue USB-C cable', 'Electronics', 'Blue', MAIN, 'Building H', 'Lab', null, 8,
    'A blue braided cable left in a lab.', 'claimed'),
  item('redNotebook', 2, 'found', 'Red notebook', 'Books & Stationery', 'Red', MAIN, 'Building E', 'Classroom', null, 19,
    'Hardcover red notebook with lecture notes.', 'claimed'),

  // --- Found items that were handed back (status returned). ---
  item('calculator', 0, 'found', 'Student calculator', 'Electronics', 'Gray', MAIN, 'Building D', 'Classroom', null, 85,
    'A gray scientific calculator, left on a desk.', 'returned'),
  item('gymBag', 1, 'found', 'Black gym bag', 'Bags', 'Black', MAIN, 'Sports Hall', 'Other', null, 80,
    'Found by the gym entrance with sports clothes inside.', 'returned'),
  item('necklace', 2, 'found', 'Gold necklace', 'Accessories', 'Gold', MAIN, 'Building F', 'Restroom', null, 74,
    'A thin gold chain, found on the floor near the mirrors.', 'returned'),
  item('flask', 3, 'found', 'Red water flask', 'Other', 'Red', MAIN, 'Building A', 'Corridor', null, 70,
    'A red steel flask with a few stickers.', 'returned'),
  item('physics', 4, 'found', 'Physics textbook', 'Books & Stationery', 'Blue', MAIN, 'Building H', 'Classroom', null, 66,
    'A blue physics textbook with some pages folded.', 'returned'),
  item('leatherWallet', 0, 'found', 'Brown leather wallet', 'Accessories', 'Brown', MAIN, 'Cairo Bank Building', 'Other', null, 62,
    'Found next to the bank entrance.', 'returned'),
  item('clearCase', 1, 'found', 'Phone in a clear case', 'Electronics', 'Pink', MAIN, 'Building L', 'Library hall', null, 58,
    'A phone in a clear case with a pink sticker on the back.', 'returned'),
  item('prayerBeads', 2, 'found', 'Prayer beads', 'Accessories', 'Black', MAIN, 'Building C', 'Prayer room', null, 55,
    'Black prayer beads with a small tassel.', 'returned'),
  item('denimJacket', 3, 'found', 'Denim jacket', 'Clothing', 'Blue', JABAL, 'Beit Al Sabbagh', 'Courtyard', null, 50,
    'A blue denim jacket, found on a courtyard bench.', 'returned'),
];

// claim(item, by, status, after, proof, photo): `after` is how many days after the item was reported.
// `photo` is the kind of proof picture drawn for it, if any.
const claim = (itemKey, by, status, after, proof, photo = null) => ({
  item: itemKey, by, status, after, proof, photo,
});

const claims = [
  // Waiting for the finder.
  claim('foundPhone', 0, 'pending', 1, 'It is my phone: black case, a crack in the top left corner and a football sticker inside the case.', 'box_photo'),
  claim('foundCharger', 4, 'pending', 1, 'I bought it last month. The cable has a small tear near the plug and I have the receipt.', 'receipt'),
  claim('foundGlasses', 1, 'pending', 1, 'Black thin frame, left lens scratched at the edge. The case is gray with a small zip.'),
  claim('watch', 0, 'pending', 2, 'It was a gift. The strap has two extra holes that I made myself.'),
  claim('watch', 2, 'pending', 4, 'The back of the watch has my initials engraved on it.'),
  claim('wallet', 4, 'pending', 3, 'Black leather, a worn corner and a bus pass in the back pocket.'),
  claim('yellowHoodie', 3, 'pending', 5, 'Size L, with a small paint stain on the right sleeve.'),
  // Refused by the finder.
  claim('yellowHoodie', 2, 'rejected', 4, 'It looks like mine. I lost a yellow hoodie around that time.'),
  claim('bracelet', 1, 'rejected', 2, 'I lost a gold bracelet in the cafeteria last week.'),
  // On items that are claimed: one approved, some of the others rejected.
  claim('toyotaKey', 0, 'approved', 1, 'Black Toyota key with a brown leather strap and a tiny silver tag with the letter L.'),
  claim('silverRing', 3, 'approved', 2, 'It is a plain band with a small scratch on the inside. I take it off to wash my hands.'),
  claim('silverRing', 4, 'rejected', 1, 'I think this is my ring.'),
  claim('umbrella', 1, 'approved', 1, 'Black folding umbrella, one rib is slightly bent. I left it after the SI202 class.', 'box_photo'),
  claim('sleeve', 2, 'approved', 2, 'Brown sleeve with a zip pocket on the front. My charger was in that pocket last week.'),
  claim('sleeve', 3, 'rejected', 1, 'Mine is a similar brown sleeve.'),
  claim('earbudCase', 4, 'approved', 2, 'The left earbud is missing since last month. The case has a dent at the bottom.'),
  claim('cable', 2, 'approved', 1, 'Blue braided cable, about one meter long, with a velcro tie around it.', 'receipt'),
  claim('redNotebook', 0, 'approved', 2, 'Red hardcover, the first page has the course code CS342 written in pencil.'),
  // Handed back.
  claim('calculator', 1, 'approved', 1, 'Gray calculator with my initials scratched under the battery cover.'),
  claim('gymBag', 2, 'approved', 2, 'Black bag with a white stripe, a pair of blue sports shoes inside.'),
  claim('necklace', 3, 'approved', 1, 'A thin gold chain with a tiny star charm. I lost it near the mirrors.'),
  claim('flask', 4, 'approved', 2, 'Red flask with two stickers: a mountain and a football.'),
  claim('physics', 0, 'approved', 1, 'Blue cover, the corner of page 112 is folded, and there is a pen mark on page 14.'),
  claim('leatherWallet', 2, 'approved', 2, 'Brown leather, three cards in it and a folded transport ticket.', 'receipt'),
  claim('leatherWallet', 3, 'rejected', 1, 'It might be my wallet.'),
  claim('clearCase', 4, 'approved', 1, 'Clear case with a pink star sticker, and a cracked screen protector.'),
  claim('prayerBeads', 1, 'approved', 2, 'Black beads with a brown tassel that I tied myself, 99 beads.'),
  claim('denimJacket', 0, 'approved', 1, 'Blue denim jacket, size S, with a small badge on the left pocket.'),
];

// A pair is a lost and a found item that match. The owner of the older report is told
// about the newer one, as the real site does when an item is reported.
const pairs = [
  ['lostPhone', 'foundPhone'], ['lostBackpack', 'foundBackpack'], ['lostCharger', 'foundCharger'],
  ['lostGlasses', 'foundGlasses'], ['lostHolder', 'foundHolder'], ['lostHoodie', 'foundHoodie'],
  ['lostUsb', 'foundUsb'], ['lostSketch', 'foundSketch'],
];

const reports = [
  { item: 'earbuds', by: 3, status: 'pending', after: 20, reason: 'This looks like a duplicate: I think the same earbuds were posted twice.' },
  { item: 'yellowHoodie', by: 4, status: 'pending', after: 26, reason: 'The photo does not look like a real hoodie from the campus, it looks like a drawing.' },
  { item: 'bracelet', by: 0, status: 'dismissed', after: 12, reason: 'The description is very short and I cannot tell if it is a real report.' },
  { item: 'beanie', by: 2, status: 'actioned', after: 21, reason: 'This post has nothing to do with a lost item, it is advertising something.' },
];

// Items that have no picture: real reports often have none.
const withoutPhoto = ['wallet', 'chem', 'earbuds', 'pencil', 'beanie', 'redNotebook', 'leatherWallet', 'prayerBeads', 'clearCase'];

module.exports = { students, admin, items, claims, pairs, reports, withoutPhoto, MAIN, JABAL };
