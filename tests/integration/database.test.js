// The location migration and the demo data. Neither leaves anything behind in
// the test database. The real demo photos are not in git, so stand-ins are used.
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const env = require('../../src/config/env');
const STRICT_MODE = require('../../src/config/sql-mode');
const { BUILDING_NAMES, SPOTS, CATEGORIES, COLORS } = require('../../src/config/lists');
const migrate = require('../../database/migrate');
const { execFileSync } = require('child_process');
const { loadDemo, demoPasswords, removeDemoItems } = require('../../database/demo');
const demoItems = require('../../database/demo-data');
const story = require('../../database/demo-story');
const { kindFor } = require('../../database/demo-art');
const { scoreMatch } = require('../../src/services/match.service');
const { UPLOAD_DIR } = require('../../src/config/multer');
const { validateItem } = require('../../src/validators/item.validator');

let connection;
// What an older items table has that migration 007 reads.
const OLD_ITEM_COLUMNS = "status VARCHAR(10) NOT NULL DEFAULT 'open', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP";

beforeAll(async () => {
  connection = await mysql.createConnection({ ...env.db, multipleStatements: true, dateStrings: ['DATE'] });
  await connection.query(STRICT_MODE);
});

// Temporary tables hide the real ones, so they must go even if a test fails halfway.
afterEach(() => connection.query('DROP TEMPORARY TABLE IF EXISTS items, users, claims, notifications'));

afterAll(async () => {
  await connection.end();
});

test('moves every old location to a building and spot, once', async () => {
  const expected = {
    Library: ['Building L', 'Library hall'],
    Cafeteria: ['Other', 'Cafeteria'],
    'Lecture Halls': ['Other', 'Classroom'],
    Labs: ['Other', 'Lab'],
    'Sports Center': ['Sports Hall', 'Other'],
    Parking: ['Other', 'Parking'],
    'Main Gate': ['Campus Gates', 'Outdoor / yard'],
    Other: ['Other', 'Other'],
  };
  await connection.query(
    `CREATE TEMPORARY TABLE items (color VARCHAR(30), location VARCHAR(100) NOT NULL, ${OLD_ITEM_COLUMNS})`,
  );
  await connection.query(
    'INSERT INTO items (location) VALUES ?',
    [Object.keys(expected).map((location) => [location])],
  );

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [rows] = await connection.query('SELECT * FROM items');
  expect(rows.map((row) => [row.building, row.spot])).toEqual(Object.values(expected));
  expect(rows[0]).not.toHaveProperty('location');
  rows.forEach((row) => {
    expect(BUILDING_NAMES).toContain(row.building);
    expect(SPOTS).toContain(row.spot);
  });
  rows.forEach((row) => expect(row.campus).toBe('Main Campus'));
  await connection.query('DROP TEMPORARY TABLE items');
});

test('a location migration that stopped half way finishes without adding columns twice', async () => {
  // The first ALTER ran (building and spot exist), but the old column and the data step did not.
  // ALTER TABLE cannot be rolled back, so the next run must skip what is already there.
  await connection.query(`CREATE TEMPORARY TABLE items (
    color VARCHAR(30), location VARCHAR(100) NOT NULL, building VARCHAR(50) NULL, spot VARCHAR(30) NULL,
    ${OLD_ITEM_COLUMNS})`);
  await connection.query("INSERT INTO items (location) VALUES ('Library'), ('Labs')");

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [rows] = await connection.query('SELECT building, spot, campus FROM items');
  expect(rows.map((row) => [row.building, row.spot, row.campus])).toEqual([
    ['Building L', 'Library hall', 'Main Campus'],
    ['Other', 'Lab', 'Main Campus'],
  ]);
  await connection.query('DROP TEMPORARY TABLE items');
});

test('an older room column is widened for SI rooms', async () => {
  await connection.query(`CREATE TEMPORARY TABLE items (
    campus VARCHAR(30) NOT NULL, room CHAR(4) NULL, ${OLD_ITEM_COLUMNS})`);

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  await connection.query("INSERT INTO items (campus, room, created_at) VALUES ('Jabal Amman Campus', 'SI202', NOW())");
  const [[row]] = await connection.query('SELECT room FROM items');
  expect(row.room).toBe('SI202');
  await connection.query('DROP TEMPORARY TABLE items');
});

test('an older database gets the phone and proof photo columns, once', async () => {
  // Temporary tables stand in for an older database; the up-to-date items table is not touched.
  await connection.query(`CREATE TEMPORARY TABLE items (campus VARCHAR(30) NOT NULL, room VARCHAR(5) NULL, ${OLD_ITEM_COLUMNS})`);
  await connection.query('CREATE TEMPORARY TABLE users (id INT, is_active BOOLEAN)');
  await connection.query('CREATE TEMPORARY TABLE claims (id INT, proof TEXT, lost_item_id INT NULL)');
  await connection.query('INSERT INTO users VALUES (1, TRUE)');

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  await connection.query("UPDATE users SET phone = '+962791234567'");
  await connection.query("INSERT INTO claims (id, proof, proof_photo_path) VALUES (1, 'x', 'a.png')");
  const [[user]] = await connection.query('SELECT phone FROM users');
  expect(user.phone).toBe('+962791234567');
  await connection.query('DROP TEMPORARY TABLE items, users, claims');
});

test('one name column becomes a first and a last name, once', async () => {
  await connection.query(`CREATE TEMPORARY TABLE items (campus VARCHAR(30) NOT NULL, room VARCHAR(5) NULL, ${OLD_ITEM_COLUMNS})`);
  await connection.query('CREATE TEMPORARY TABLE users (id INT, name VARCHAR(100) NOT NULL, is_active BOOLEAN, phone VARCHAR(16) NULL)');
  await connection.query('CREATE TEMPORARY TABLE claims (id INT, proof TEXT, proof_photo_path VARCHAR(255) NULL, lost_item_id INT NULL)');
  const names = [
    'Sara Ali', 'Demo Student 1', 'Admin', '  Mary   Ann  Abu Zaid ', 'أحمد الحسن', `${'a'.repeat(60)} ${'b'.repeat(30)}`,
  ];
  await connection.query('INSERT INTO users (id, name, is_active) VALUES ?', [names.map((name, index) => [index + 1, name, true])]);

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [rows] = await connection.query('SELECT * FROM users ORDER BY id');
  expect(rows.map((row) => [row.first_name, row.last_name])).toEqual([
    ['Sara', 'Ali'],
    ['Demo', 'Student 1'],
    // One word: the last name is left empty, and the account still works.
    ['Admin', ''],
    ['Mary', 'Ann  Abu Zaid'],
    ['أحمد', 'الحسن'],
    // Longer than 50 characters: cut, not an error.
    ['a'.repeat(50), 'b'.repeat(30)],
  ]);
  expect(rows[0]).not.toHaveProperty('name');
  const [[first]] = await connection.query("SHOW COLUMNS FROM users LIKE 'first_name'");
  expect(first).toMatchObject({ Type: 'varchar(50)', Null: 'NO', Default: null });
  await connection.query('DROP TEMPORARY TABLE items, users, claims');
});

test('an older database gets returned_at, filled from the day the item was reported', async () => {
  await connection.query(`CREATE TEMPORARY TABLE items (campus VARCHAR(30) NOT NULL, room VARCHAR(5) NULL, ${OLD_ITEM_COLUMNS})`);
  await connection.query("INSERT INTO items (campus, status, created_at) VALUES ('x', 'returned', '2026-10-05 12:00:00'), ('x', 'open', '2026-10-06 12:00:00')");

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [rows] = await connection.query('SELECT status, returned_at FROM items ORDER BY created_at');
  expect(rows[0].returned_at).not.toBeNull();
  expect(rows[1].returned_at).toBeNull();
  await connection.query('DROP TEMPORARY TABLE items');
});

test('an older database gets the notifications index, once', async () => {
  await connection.query('CREATE TEMPORARY TABLE notifications (id INT, user_id INT, is_read BOOLEAN, created_at TIMESTAMP)');

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [indexes] = await connection.query("SHOW INDEX FROM notifications WHERE Key_name = 'idx_notifications_user_read'");
  expect(indexes.map((row) => row.Column_name)).toEqual(['user_id', 'is_read', 'created_at']);
  await connection.query('DROP TEMPORARY TABLE notifications');
});

test('the old Jabal Amman building becomes its own campus', async () => {
  await connection.query(`CREATE TEMPORARY TABLE items (
    color VARCHAR(30), building VARCHAR(50) NOT NULL, spot VARCHAR(30) NOT NULL,
    room CHAR(4) NULL, ${OLD_ITEM_COLUMNS})`);
  await connection.query(`INSERT INTO items (building, spot) VALUES
    ('Jabal Amman Campus', 'Classroom'), ('Jabal Amman Campus', 'Bus'), ('Building H', 'Bus')`);

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  const [rows] = await connection.query('SELECT campus, building, spot FROM items');
  expect(rows.map((row) => [row.campus, row.building, row.spot])).toEqual([
    ['Jabal Amman Campus', 'Other', 'Classroom'],
    ['Jabal Amman Campus', 'Other', 'Other'],
    ['Main Campus', 'Building H', 'Bus'],
  ]);
  await connection.query('DROP TEMPORARY TABLE items');
});

describe('demo data', () => {
  let photoDir;
  const passwords = { student: 'demo-student-pass', admin: 'demo-admin-pass' };
  const madeUpOnly = { items: [], passwords };

  const uploads = async () => (await fs.readdir(UPLOAD_DIR).catch(() => [])).filter((file) => !file.endsWith('.thumb.webp'));
  const cleanUp = async () => {
    await connection.query("DELETE FROM users WHERE email LIKE 'demo%@findit.local'");
    await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  };
  const rows = async (sql, params = []) => (await connection.query(sql, params))[0];
  const demoRows = () => rows(
    `SELECT items.*, users.email FROM items
     JOIN users ON users.id = items.user_id WHERE users.email LIKE 'demo%@findit.local'`,
  );

  beforeAll(async () => {
    photoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'findit-demo-'));
    const PNG = await sharp({
      create: { width: 4, height: 2, channels: 3, background: '#2440a8' },
    }).png().toBuffer();
    // demo-data.js names a photo by its number in the export; the loader finds the file whose
    // name starts with 0000 and that number, so the stand-ins are named the same way.
    await Promise.all(demoItems.filter((item) => item.photo)
      .map((item) => fs.writeFile(path.join(photoDir, `0000${item.photo}-PHOTO.png`), PNG)));
  });
  beforeEach(cleanUp);
  afterAll(async () => {
    await cleanUp();
    await fs.rm(photoDir, { recursive: true, force: true });
  });

  describe('the story itself', () => {
    const byKey = new Map(story.items.map((item) => [item.key, item]));
    const claimsOf = (key) => story.claims.filter((claim) => claim.item === key);

    test('every item passes the form rules and uses listed values', () => {
      const isoDay = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
      for (const item of [...demoItems, ...story.items]) {
        const date = item.event_date || isoDay(item.ago);
        expect(validateItem({ ...item, event_date: date, room: item.room || '' }).errors).toEqual([]);
        expect(CATEGORIES).toContain(item.category);
        expect(COLORS).toContain(item.color);
      }
      // The real items come from a chat of real students: no phone number, address or link may
      // be left in a title, a description or a room.
      for (const item of demoItems) {
        const text = `${item.title} ${item.description}`;
        expect(text).not.toMatch(/\d{7,}/);
        expect(text).not.toMatch(/@|https?:|www\./i);
      }
      const titles = [...demoItems, ...story.items].map((item) => `${item.type} ${item.title}`);
      expect(new Set(titles).size).toBe(titles.length);
      expect(new Set(byKey.keys()).size).toBe(story.items.length);
    });

    test('is a few months of use: 40 to 60 items, both campuses, every status, last 90 days', () => {
      expect(story.items.length).toBeGreaterThanOrEqual(40);
      expect(story.items.length).toBeLessThanOrEqual(60);
      expect(new Set(story.items.map((item) => item.campus))).toEqual(new Set([story.MAIN, story.JABAL]));
      expect(new Set(story.items.map((item) => item.status))).toEqual(new Set(['open', 'claimed', 'returned']));
      expect(new Set(story.items.map((item) => item.type))).toEqual(new Set(['lost', 'found']));
      expect(Math.max(...story.items.map((item) => item.ago))).toBeLessThanOrEqual(90);
      expect(Math.max(...story.items.map((item) => item.ago))).toBeGreaterThanOrEqual(80);
      expect(Math.min(...story.items.map((item) => item.ago))).toBeGreaterThanOrEqual(1);
    });

    test('claims are on found items of someone else, and agree with the item status', () => {
      for (const claim of story.claims) {
        const target = byKey.get(claim.item);
        expect(target).toBeDefined();
        expect(target.type).toBe('found');
        expect(claim.by).not.toBe(target.owner);
        expect(target.ago - claim.after).toBeGreaterThanOrEqual(1);
        expect(claim.proof.length).toBeGreaterThanOrEqual(10);
      }
      const pairsOfClaims = story.claims.map((claim) => `${claim.item}:${claim.by}`);
      expect(new Set(pairsOfClaims).size).toBe(pairsOfClaims.length);

      for (const target of story.items) {
        const approved = claimsOf(target.key).filter((claim) => claim.status === 'approved');
        // Claimed and returned items have exactly one approved claim, open items none.
        expect(approved).toHaveLength(target.status === 'open' ? 0 : 1);
      }
      expect(new Set(story.claims.map((claim) => claim.status))).toEqual(new Set(['pending', 'approved', 'rejected']));
      expect(story.claims.filter((claim) => claim.photo).length).toBeGreaterThanOrEqual(3);
    });

    test('pairs are lost and found items of different students that score 60 or more', () => {
      expect(story.pairs.length).toBeGreaterThanOrEqual(8);
      for (const [lostKey, foundKey] of story.pairs) {
        const lost = byKey.get(lostKey);
        const found = byKey.get(foundKey);
        expect([lost.type, found.type]).toEqual(['lost', 'found']);
        expect(lost.owner).not.toBe(found.owner);
        expect([lost.status, found.status]).toEqual(['open', 'open']);
        // Dates only matter as differences, so any one day works for the score.
        const day = (item) => new Date(Date.UTC(2026, 11, 27 - item.ago)).toISOString().slice(0, 10);
        expect(scoreMatch({ ...lost, event_date: day(lost) }, { ...found, event_date: day(found) }).score).toBeGreaterThanOrEqual(60);
      }
    });

    test('draws what the title says: a keychain on a backpack does not make it a ring', () => {
      expect(kindFor('Blue backpack with a red keychain', 'Bags')).toBe('backpack');
      expect(kindFor('Gold bracelet', 'Accessories')).toBe('ring');
      expect(kindFor('Mystery', 'Other')).toBe('box');
    });

    test('has reports in every state and only fake phone numbers', () => {
      expect(new Set(story.reports.map((report) => report.status))).toEqual(new Set(['pending', 'dismissed', 'actioned']));
      for (const report of story.reports) {
        expect(report.reason.length).toBeGreaterThanOrEqual(10);
        expect(report.by).not.toBe(byKey.get(report.item).owner);
      }
      for (const student of story.students.filter((one) => one.phone)) {
        expect(student.phone).toMatch(/^\+96279000\d{4}$/);
      }
      expect(story.students.some((student) => !student.phone)).toBe(true);
    });
  });

  describe('loading it', () => {
    test('adds five students and an admin who can log in, and adds nothing the second time', async () => {
      expect(await loadDemo(connection, madeUpOnly)).toBe(story.items.length);
      expect(await loadDemo(connection, madeUpOnly)).toBe(0);

      const users = await rows("SELECT * FROM users WHERE email LIKE 'demo%@findit.local' ORDER BY email");
      expect(users.map((user) => user.email)).toEqual([
        'demo.admin@findit.local', 'demo1@findit.local', 'demo2@findit.local',
        'demo3@findit.local', 'demo4@findit.local', 'demo5@findit.local',
      ]);
      const admin = users.find((user) => user.role === 'admin');
      expect(admin.email).toBe('demo.admin@findit.local');
      expect(await bcrypt.compare(passwords.admin, admin.password_hash)).toBe(true);
      for (const user of users.filter((one) => one.role === 'student')) {
        expect(await bcrypt.compare(passwords.student, user.password_hash)).toBe(true);
        expect(user.is_active).toBe(1);
      }
      expect(users.filter((user) => user.phone).every((user) => /^\+96279000\d{4}$/.test(user.phone))).toBe(true);
    });

    test('puts items in the last three months with created_at following the date', async () => {
      await loadDemo(connection, madeUpOnly);
      const items = await demoRows();
      expect(items).toHaveLength(story.items.length);
      const oldest = Math.min(...items.map((item) => new Date(item.event_date)));
      expect((Date.now() - oldest) / 86_400_000).toBeLessThanOrEqual(92);
      expect(items.every((item) => new Date(item.created_at) <= new Date())).toBe(true);
      expect(items.filter((item) => item.is_hidden)).toHaveLength(1);
    });

    test('keeps claims, statuses and photos consistent', async () => {
      await loadDemo(connection, madeUpOnly);
      const claimRows = await rows(
        `SELECT claims.*, items.status AS item_status, items.type, items.user_id AS finder_id FROM claims
         JOIN items ON items.id = claims.item_id`,
      );
      expect(new Set(claimRows.map((claim) => claim.status))).toEqual(new Set(['pending', 'approved', 'rejected']));
      expect(claimRows.every((claim) => claim.type === 'found' && claim.claimant_id !== claim.finder_id)).toBe(true);
      // An approved claim means the item is claimed or returned, and the other way round.
      for (const claim of claimRows.filter((one) => one.status === 'approved')) {
        expect(['claimed', 'returned']).toContain(claim.item_status);
        expect(claim.decided_at).not.toBeNull();
      }
      expect(claimRows.filter((claim) => claim.status === 'pending').every((claim) => claim.decided_at === null)).toBe(true);
      const unclaimed = await rows(
        `SELECT items.id FROM items JOIN users ON users.id = items.user_id
         WHERE users.email LIKE 'demo%@findit.local' AND items.status <> 'open'
           AND NOT EXISTS (SELECT 1 FROM claims WHERE claims.item_id = items.id AND claims.status = 'approved')`,
      );
      expect(unclaimed).toEqual([]);

      const files = (await uploads()).sort();
      const expected = [...(await demoRows()), ...claimRows].map((row) => row.photo_path || row.proof_photo_path).filter(Boolean).sort();
      expect(files).toEqual(expected);
      expect(files.every((file) => /^[0-9a-f]{32}\.webp$/.test(file))).toBe(true);
    });

    test('has notifications of every type, some read and some unread, each for the right student', async () => {
      await loadDemo(connection, madeUpOnly);
      const list = await rows(
        `SELECT notifications.*, items.user_id AS owner_id FROM notifications
         JOIN items ON items.id = notifications.item_id`,
      );
      expect(new Set(list.map((one) => one.type))).toEqual(new Set(['new_claim', 'claim_approved', 'claim_rejected', 'match']));
      expect(list.some((one) => one.is_read)).toBe(true);
      expect(list.some((one) => !one.is_read)).toBe(true);
      // A new claim goes to the finder, and nobody is told about their own action.
      expect(list.filter((one) => one.type === 'new_claim').every((one) => one.user_id === one.owner_id)).toBe(true);
      expect(list.filter((one) => ['claim_approved', 'claim_rejected'].includes(one.type)).every((one) => one.user_id !== one.owner_id)).toBe(true);
      expect(list.every((one) => one.message.length <= 255)).toBe(true);
      expect(list.filter((one) => one.type === 'match').length).toBe(story.pairs.length);
      // Everyone has something to see.
      expect(new Set(list.map((one) => one.user_id)).size).toBeGreaterThanOrEqual(5);
    });

    test('has reports in every state, and hides the item of an actioned one', async () => {
      await loadDemo(connection, madeUpOnly);
      const list = await rows(
        'SELECT reports.*, items.is_hidden, items.user_id AS owner_id FROM reports JOIN items ON items.id = reports.item_id',
      );
      expect(list.map((one) => one.status).sort()).toEqual(story.reports.map((one) => one.status).sort());
      expect(list.every((one) => one.reporter_id !== one.owner_id)).toBe(true);
      expect(list.filter((one) => one.status === 'actioned').every((one) => one.is_hidden)).toBe(true);
      expect(list.filter((one) => one.status !== 'actioned').every((one) => !one.is_hidden)).toBe(true);
    });

    test('puts each reviewed report in the admin log, once', async () => {
      await loadDemo(connection, madeUpOnly);
      await loadDemo(connection, madeUpOnly);
      const log = await rows(
        `SELECT admin_actions.*, users.email FROM admin_actions JOIN users ON users.id = admin_actions.admin_id
         WHERE users.email = 'demo.admin@findit.local' ORDER BY admin_actions.id`,
      );
      const reviewed = story.reports.filter((one) => one.status !== 'pending');
      expect(log).toHaveLength(reviewed.length);
      expect(new Set(log.map((one) => one.action))).toEqual(new Set(['dismiss_report', 'action_report']));
      expect(log.every((one) => one.target_type === 'report' && one.summary.length <= 255)).toBe(true);
      // Each entry names a real report, and the report's status agrees with the entry.
      for (const entry of log) {
        const [report] = await rows('SELECT status FROM reports WHERE id = ?', [entry.target_id]);
        expect(report.status).toBe(entry.action === 'dismiss_report' ? 'dismissed' : 'actioned');
      }
    });

    test('with the real photos, adds those items too, spread over the five students', async () => {
      const total = demoItems.length + story.items.length;
      expect(await loadDemo(connection, { photoDir, passwords })).toBe(total);
      expect(await loadDemo(connection, { photoDir, passwords })).toBe(0);
      const owners = await rows(
        `SELECT DISTINCT users.email FROM items JOIN users ON users.id = items.user_id
         WHERE items.title IN (?)`,
        [demoItems.map((item) => item.title)],
      );
      expect(owners.map((owner) => owner.email).sort()).toEqual([1, 2, 3, 4, 5].map((n) => `demo${n}@findit.local`));
      // Every real item with a photo has its own file; the others have none.
      const stored = await rows(
        "SELECT photo_path FROM items WHERE CONCAT(type, '|', title) IN (?) AND photo_path IS NOT NULL",
        [demoItems.map((item) => `${item.type}|${item.title}`)],
      );
      expect(stored).toHaveLength(demoItems.filter((item) => item.photo).length);
    });

    test('a real item that was handed back is returned, and a found one has an approved claim', async () => {
      await loadDemo(connection, { photoDir, passwords });
      const handedBack = demoItems.filter((item) => item.returned);
      expect(handedBack.length).toBeGreaterThan(0);
      for (const item of handedBack) {
        const [row] = await rows('SELECT * FROM items WHERE type = ? AND title = ?', [item.type, item.title]);
        expect(row.status).toBe('returned');
        expect(row.returned_at).not.toBeNull();
        const claims = await rows('SELECT * FROM claims WHERE item_id = ?', [row.id]);
        if (item.type === 'found') {
          expect(claims.map((claim) => claim.status)).toEqual(['approved']);
          expect(claims[0].claimant_id).not.toBe(row.user_id);
        } else {
          expect(claims).toEqual([]);
        }
      }
    });

    test('tells the owner of the older item about a new real item that matches it, once', async () => {
      const found = demoItems.find((item) => item.title === 'Black calculator');
      const lost = demoItems.find((item) => item.title === 'Calculator lost in Building H');
      expect(found && lost).toBeTruthy();
      await loadDemo(connection, { photoDir, items: demoItems, story: { ...story, items: [], claims: [], pairs: [], reports: [], withoutPhoto: [] }, passwords });
      const before = await rows("SELECT COUNT(*) AS n FROM notifications WHERE type = 'match'");
      await loadDemo(connection, { photoDir, items: demoItems, story: { ...story, items: [], claims: [], pairs: [], reports: [], withoutPhoto: [] }, passwords });
      const after = await rows("SELECT COUNT(*) AS n FROM notifications WHERE type = 'match'");
      expect(before[0].n).toBeGreaterThan(0);
      expect(after[0].n).toBe(before[0].n);
    });

    test('removeDemoItems clears the demo students\' items and their photo files, nothing else', async () => {
      await loadDemo(connection, { photoDir, passwords });
      const [other] = await connection.query(
        "INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('Other', 'Student', 'other-student@findit.local', '!')",
      );
      await connection.query(
        `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, event_date, description)
         VALUES (?, 'lost', 'Not a demo item', 'Other', 'Other', 'Main Campus', 'Other', 'Other', '2026-01-01', 'x')`,
        [other.insertId],
      );
      expect((await uploads()).length).toBeGreaterThan(0);

      const removed = await removeDemoItems(connection);

      expect(removed).toBe(demoItems.length + story.items.length);
      expect(await demoRows()).toEqual([]);
      expect((await rows("SELECT title FROM items WHERE title = 'Not a demo item'"))).toHaveLength(1);
      expect(await uploads()).toEqual([]);
      expect(await removeDemoItems(connection)).toBe(0);
      await connection.query("DELETE FROM users WHERE email = 'other-student@findit.local'");
    });

    test('brings an older demo student, who could not log in, up to date', async () => {
      await connection.query(
        "INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('Demo', 'Student 1', 'demo1@findit.local', '!')",
      );
      await loadDemo(connection, madeUpOnly);
      const [user] = await rows("SELECT * FROM users WHERE email = 'demo1@findit.local'");
      expect([user.first_name, user.last_name]).toEqual(['Layla', 'Haddad']);
      expect(await bcrypt.compare(passwords.student, user.password_hash)).toBe(true);
    });

    test('removes the old sample student and its items', async () => {
      const [{ insertId }] = await connection.query(
        "INSERT INTO users (first_name, last_name, email, password_hash) VALUES ('Demo', 'Student', 'demo@findit.local', '!')",
      );
      await connection.query(
        `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, event_date, description)
         VALUES (?, 'lost', 'Old sample', 'Other', 'Other', 'Main Campus', 'Other', 'Other', '2026-01-01', 'x')`,
        [insertId],
      );

      await loadDemo(connection, madeUpOnly);

      expect((await demoRows()).map((row) => row.title)).not.toContain('Old sample');
    });
  });

  describe('when something is wrong', () => {
    test('a missing photo changes nothing', async () => {
      const items = [...demoItems, { ...demoItems[0], title: 'No file', photo: 'missing.jpg' }];

      await expect(loadDemo(connection, { photoDir, items, passwords })).rejects.toThrow('missing.jpg is missing');

      expect(await demoRows()).toEqual([]);
      expect(await rows("SELECT id FROM users WHERE email LIKE 'demo%@findit.local'")).toEqual([]);
      expect(await uploads()).toEqual([]);
    });

    test('a failure halfway rolls back the rows and removes the saved pictures', async () => {
      const broken = { ...story, claims: [...story.claims, { ...story.claims[0], item: 'watch', by: 99 }] };

      await expect(loadDemo(connection, { items: [], story: broken, passwords })).rejects.toThrow();

      expect(await demoRows()).toEqual([]);
      expect(await uploads()).toEqual([]);
    });

    test('needs both demo passwords in .env', () => {
      const saved = { ...process.env };
      try {
        delete process.env.DEMO_STUDENT_PASSWORD;
        process.env.DEMO_ADMIN_PASSWORD = 'something';
        expect(() => demoPasswords()).toThrow('DEMO_STUDENT_PASSWORD');
        process.env.DEMO_STUDENT_PASSWORD = 'something';
        expect(demoPasswords()).toEqual({ student: 'something', admin: 'something' });
      } finally {
        process.env.DEMO_STUDENT_PASSWORD = saved.DEMO_STUDENT_PASSWORD;
        process.env.DEMO_ADMIN_PASSWORD = saved.DEMO_ADMIN_PASSWORD;
        if (saved.DEMO_STUDENT_PASSWORD === undefined) delete process.env.DEMO_STUDENT_PASSWORD;
        if (saved.DEMO_ADMIN_PASSWORD === undefined) delete process.env.DEMO_ADMIN_PASSWORD;
      }
    });

    test('the command refuses to run against the test or production setup', () => {
      for (const NODE_ENV of ['test', 'production']) {
        let output = '';
        try {
          execFileSync(process.execPath, [path.join(__dirname, '../../database/demo.js')], {
            // Settings that pass the production checks, so the demo guard is what stops it.
            env: {
              ...process.env, NODE_ENV, DB_USER: 'findit_app', DB_PASSWORD: 'not-empty', SESSION_SECRET: 'f3a9c1d27b8e4056a1b2c3d4e5f60718293a4b5c6d7e8f90',
            },
            stdio: 'pipe',
          });
        } catch (error) {
          output = String(error.stderr);
        }
        expect(output).toContain('dev database only');
      }
    });
  });
});
