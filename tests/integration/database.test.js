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
const { loadDemo, DEMO_USERS } = require('../../database/demo');
const demoItems = require('../../database/demo-data');
const { UPLOAD_DIR } = require('../../src/config/multer');
const { validateItem } = require('../../src/validators/item.validator');

let connection;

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
    'CREATE TEMPORARY TABLE items (color VARCHAR(30), location VARCHAR(100) NOT NULL)',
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

test('an older room column is widened for SI rooms', async () => {
  await connection.query(`CREATE TEMPORARY TABLE items (
    campus VARCHAR(30) NOT NULL, room CHAR(4) NULL)`);

  expect(await migrate(connection)).toBe(true);
  expect(await migrate(connection)).toBe(false);

  await connection.query("INSERT INTO items VALUES ('Jabal Amman Campus', 'SI202')");
  const [[row]] = await connection.query('SELECT room FROM items');
  expect(row.room).toBe('SI202');
  await connection.query('DROP TEMPORARY TABLE items');
});

test('an older database gets the phone and proof photo columns, once', async () => {
  // Temporary tables stand in for an older database; the up-to-date items table is not touched.
  await connection.query('CREATE TEMPORARY TABLE items (campus VARCHAR(30) NOT NULL, room VARCHAR(5) NULL)');
  await connection.query('CREATE TEMPORARY TABLE users (id INT, is_active BOOLEAN)');
  await connection.query('CREATE TEMPORARY TABLE claims (id INT, proof TEXT)');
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
  await connection.query('CREATE TEMPORARY TABLE items (campus VARCHAR(30) NOT NULL, room VARCHAR(5) NULL)');
  await connection.query('CREATE TEMPORARY TABLE users (id INT, name VARCHAR(100) NOT NULL, is_active BOOLEAN, phone VARCHAR(16) NULL)');
  await connection.query('CREATE TEMPORARY TABLE claims (id INT, proof TEXT, proof_photo_path VARCHAR(255) NULL)');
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
    room CHAR(4) NULL)`);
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

  const uploads = () => fs.readdir(UPLOAD_DIR).catch(() => []);
  const cleanUp = async () => {
    await connection.query("DELETE FROM users WHERE email LIKE 'demo%@findit.local'");
    await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  };
  const demoRows = async () => {
    const [rows] = await connection.query(
      `SELECT items.*, users.email, users.password_hash FROM items
       JOIN users ON users.id = items.user_id WHERE users.email LIKE 'demo%@findit.local'`,
    );
    return rows;
  };

  beforeAll(async () => {
    photoDir = await fs.mkdtemp(path.join(os.tmpdir(), 'findit-demo-'));
    const PNG = await sharp({
      create: { width: 4, height: 2, channels: 3, background: '#2440a8' },
    }).png().toBuffer();
    await Promise.all(demoItems.filter((item) => item.photo)
      .map((item) => fs.writeFile(path.join(photoDir, item.photo), PNG)));
  });
  beforeEach(cleanUp);
  afterAll(async () => {
    await cleanUp();
    await fs.rm(photoDir, { recursive: true, force: true });
  });

  test('every item passes the form rules and uses listed values', () => {
    for (const item of demoItems) {
      expect(validateItem({ ...item, room: item.room || '' }).errors).toEqual([]);
      expect(CATEGORIES).toContain(item.category);
      expect(COLORS).toContain(item.color);
    }
    expect(new Set(demoItems.map((item) => item.title)).size).toBe(demoItems.length);
  });

  test('loads each item once, shared among users who cannot log in', async () => {
    expect(await loadDemo(connection, { photoDir })).toBe(demoItems.length);
    expect(await loadDemo(connection, { photoDir })).toBe(0);

    const rows = await demoRows();
    expect(rows).toHaveLength(demoItems.length);
    expect(new Set(rows.map((row) => row.email)).size).toBe(DEMO_USERS.length);
    const files = await uploads();
    expect(files.sort()).toEqual(rows.map((row) => row.photo_path).filter(Boolean).sort());
    expect(files.every((file) => /^[0-9a-f]{32}\.png$/.test(file))).toBe(true);
    expect(await bcrypt.compare('!', rows[0].password_hash)).toBe(false);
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

    await loadDemo(connection, { photoDir });

    expect((await demoRows()).map((row) => row.title)).not.toContain('Old sample');
  });

  test('a missing photo changes nothing', async () => {
    const items = [...demoItems, { ...demoItems[0], title: 'No file', photo: 'missing.jpg' }];

    await expect(loadDemo(connection, { photoDir, items })).rejects.toThrow('missing.jpg is missing');

    expect(await demoRows()).toEqual([]);
    expect(await uploads()).toEqual([]);
  });
});
