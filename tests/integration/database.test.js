// The location migration and the seed data. Neither test leaves anything behind
// in the test database.
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const env = require('../../src/config/env');
const STRICT_MODE = require('../../src/config/sql-mode');
const { BUILDING_NAMES, SPOTS, CATEGORIES, COLORS } = require('../../src/config/lists');
const migrate = require('../../database/migrate');
const readSql = require('../../database/read-sql');
const { validateItem } = require('../../src/validators/item.validator');

let connection;

beforeAll(async () => {
  connection = await mysql.createConnection({ ...env.db, multipleStatements: true, dateStrings: ['DATE'] });
  await connection.query(STRICT_MODE);
});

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
  await connection.query('DROP TEMPORARY TABLE items');
});

test('seed data passes the form rules, is not added twice and has no usable password', async () => {
  // Rolled back at the end, so the test database keeps no demo rows.
  await connection.beginTransaction();
  try {
    await connection.query(readSql('seed.sql'));
    await connection.query(readSql('seed.sql'));

    const [users] = await connection.query("SELECT * FROM users WHERE email = 'demo@findit.local'");
    expect(users).toHaveLength(1);
    const [items] = await connection.query('SELECT * FROM items WHERE user_id = ?', [users[0].id]);
    expect(items).toHaveLength(8);
    for (const item of items) {
      expect(validateItem({ ...item, room: item.room || '' }).errors).toEqual([]);
      expect(CATEGORIES).toContain(item.category);
      expect(COLORS).toContain(item.color);
    }
    expect(await bcrypt.compare('!', users[0].password_hash)).toBe(false);
  } finally {
    await connection.rollback();
  }
});
