const mysql = require('mysql2/promise');
const env = require('../../src/config/env');
const pool = require('../../src/config/db');

// The tests run as the same limited user the app does, so these show what the app could do
// if it were attacked.
let connection;

beforeAll(async () => {
  connection = await pool.getConnection();
});

afterAll(async () => {
  connection.release();
  await pool.end();
});

// The error number, or null when the statement was allowed.
async function errno(sql) {
  try {
    await connection.query(sql);
    return null;
  } catch (error) {
    return error.errno;
  }
}

const DENIED = [1044, 1045, 1142, 1227, 1370];

describe('the database user the app runs as', () => {
  test('is not root', () => {
    expect(env.db.user).not.toBe('root');
  });

  test('can read and write rows', async () => {
    const [[row]] = await connection.query('SELECT COUNT(*) AS total FROM users');

    expect(row.total).toBeGreaterThanOrEqual(0);
    expect(await errno("DELETE FROM notifications WHERE id = 0")).toBeNull();
  });

  test.each([
    ['create a table', 'CREATE TABLE findit_probe (id INT)'],
    ['drop a table', 'DROP TABLE findit_probe_that_does_not_exist'],
    ['alter a table', 'ALTER TABLE users ADD COLUMN findit_probe INT'],
    ['truncate a table', 'TRUNCATE TABLE findit_probe_that_does_not_exist'],
    ['create a database', 'CREATE DATABASE findit_probe'],
    ['drop the database', `DROP DATABASE ${'`findit_probe_that_does_not_exist`'}`],
    ['create another user', "CREATE USER 'findit_probe'@'localhost'"],
    ['grant itself more rights', `GRANT ALL ON ${'`findit_test`'}.* TO '${env.db.user}'@'${env.dbUserHost}'`],
    ['read the account table', 'SELECT * FROM mysql.user'],
    ['create a stored routine', 'CREATE PROCEDURE findit_probe() SELECT 1'],
  ])('cannot %s', async (_, sql) => {
    expect(DENIED).toContain(await errno(sql));
  });

  test('has no broad grants, and none outside the two FindIt databases', async () => {
    const [rows] = await connection.query('SHOW GRANTS');
    // a new MariaDB install opens its empty "test" database to everyone, which is not our grant
    const grants = rows.map((row) => Object.values(row)[0])
      .filter((line) => !line.startsWith('GRANT USAGE') && !/ON `test[^`]*`\.\* TO PUBLIC/.test(line));

    expect(grants.length).toBeGreaterThan(0);
    grants.forEach((line) => {
      expect(line).not.toMatch(/ALL PRIVILEGES|WITH GRANT OPTION|\bON \*\.\*/);
      expect(line).toMatch(/ON `(findit|findit_test)`\.\*/);
    });
  });

  test('cannot see the server\'s own databases', async () => {
    const [rows] = await connection.query('SHOW DATABASES');

    // XAMPP's empty "test" database is open to every user by default, so it can show up here.
    expect(rows.map((row) => row.Database)).not.toContain('mysql');
  });

  test('a wrong password is refused', async () => {
    await expect(mysql.createConnection({ ...env.db, password: `${env.db.password}x` })).rejects.toMatchObject({ errno: 1045 });
  });
});
