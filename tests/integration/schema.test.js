const pool = require('../../src/config/db');

// Needs "npm run db:setup" to have been run once.
afterAll(() => pool.end());

describe('database schema', () => {
  test('tests use the test database', async () => {
    const [rows] = await pool.query('SELECT DATABASE() AS name');

    expect(rows[0].name).toBe('findit_test');
  });

  test('the tables exist', async () => {
    const [rows] = await pool.query(
      'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()',
    );

    expect(rows.map((row) => row.name).sort()).toEqual(
      ['claims', 'items', 'notifications', 'reports', 'sessions', 'users'],
    );
  });

  test('strict mode rejects an invalid value', async () => {
    const insert = pool.execute(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      ['Test', 'strict@test.local', 'x', 'superuser'],
    );

    await expect(insert).rejects.toThrow();
  });
});
