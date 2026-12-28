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
      ['admin_actions', 'claims', 'items', 'notifications', 'recovery_codes', 'reports', 'security_events', 'sessions', 'users'],
    );
  });

  test('users have a phone column and claims a proof photo column', async () => {
    const columns = async (table) => (await pool.query(`SHOW COLUMNS FROM ${table}`))[0];
    const phone = (await columns('users')).find((column) => column.Field === 'phone');
    const photo = (await columns('claims')).find((column) => column.Field === 'proof_photo_path');

    // E.164 is at most 15 digits and a plus sign. Both are optional.
    expect(phone).toMatchObject({ Type: 'varchar(16)', Null: 'YES' });
    expect(photo).toMatchObject({ Type: 'varchar(255)', Null: 'YES' });
  });

  test('a claim can point at a lost report, and deleting the report only clears the link', async () => {
    const [rows] = await pool.query(
      `SELECT DELETE_RULE AS rule FROM information_schema.referential_constraints
       WHERE constraint_schema = DATABASE() AND constraint_name = 'fk_claims_lost_item'`,
    );

    expect(rows).toEqual([{ rule: 'SET NULL' }]);
  });

  test('strict mode rejects an invalid value', async () => {
    const insert = pool.execute(
      'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      ['Test', 'User', 'strict@test.local', 'x', 'superuser'],
    );

    await expect(insert).rejects.toThrow();
  });
});
