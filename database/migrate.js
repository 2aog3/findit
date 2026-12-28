const readSql = require('./read-sql');

async function column(connection, name, table = 'items') {
  // names are our own constants, never user input
  const [rows] = await connection.query(`SHOW COLUMNS FROM ${table} LIKE '${name}'`);
  return rows[0];
}

// ALTER TABLE cannot roll back, so a half-finished run must be able to finish. ADD COLUMN IF NOT EXISTS is MariaDB-only,
// so missing columns are found first and added here (works on MySQL too).
async function addMissingColumns(connection, columns, table = 'items') {
  for (const [name, definition] of columns) {
    if (!(await column(connection, name, table))) {
      await connection.query(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
    }
  }
}

// Brings an older database up to date (schema.sql only creates missing tables). Needs multipleStatements.
async function migrate(connection) {
  let changed = false;

  if (await column(connection, 'location')) {
    await addMissingColumns(connection, [
      ['building', 'VARCHAR(50) NULL AFTER color'],
      ['spot', 'VARCHAR(30) NULL AFTER building'],
      ['room', 'CHAR(4) NULL AFTER spot'],
    ]);
    await connection.query(readSql('migrations/001_gju_locations.sql'));
    changed = true;
  }

  // the campus column keeps its default only while 002 is unfinished
  const campus = await column(connection, 'campus');
  if (!campus || campus.Default !== null) {
    await addMissingColumns(connection, [['campus', "VARCHAR(30) NOT NULL DEFAULT 'Main Campus' AFTER color"]]);
    await connection.query(readSql('migrations/002_campus.sql'));
    changed = true;
  }

  // SI202 is one character longer than H202
  if ((await column(connection, 'room')).Type === 'char(4)') {
    await connection.query(readSql('migrations/003_longer_room.sql'));
    changed = true;
  }

  // phone numbers and claim photos arrived together, so one column stands for both
  if (!(await column(connection, 'phone', 'users'))) {
    await connection.query(readSql('migrations/004_phone_and_proof_photo.sql'));
    changed = true;
  }

  // the old single name column is still there
  if (await column(connection, 'name', 'users')) {
    await connection.query(readSql('migrations/005_split_names.sql'));
    changed = true;
  }

  // serves the unread count in the navbar
  const [indexes] = await connection.query("SHOW INDEX FROM notifications WHERE Key_name = 'idx_notifications_user_read'");
  if (indexes.length === 0) {
    await connection.query(readSql('migrations/006_notification_index.sql'));
    changed = true;
  }

  // when an item was returned (the dashboard counts them per month)
  if (!(await column(connection, 'returned_at'))) {
    await connection.query(readSql('migrations/007_returned_at.sql'));
    changed = true;
  }

  // handover problems share the reports queue with suspicious reports
  if (!(await column(connection, 'kind', 'reports'))) {
    await connection.query(readSql('migrations/008_report_kind.sql'));
    changed = true;
  }

  // lockout, session version and two-factor login
  if (!(await column(connection, 'totp_last_counter', 'users'))) {
    await addMissingColumns(connection, [
      ['failed_logins', 'SMALLINT UNSIGNED NOT NULL DEFAULT 0'],
      ['locked_until', 'DATETIME NULL'],
      ['session_version', 'INT UNSIGNED NOT NULL DEFAULT 0'],
      ['totp_secret', 'VARCHAR(255) NULL'],
      ['totp_enabled', 'BOOLEAN NOT NULL DEFAULT FALSE'],
      ['totp_last_counter', 'BIGINT UNSIGNED NULL'],
    ], 'users');
    changed = true;
  }

  return changed;
}

module.exports = migrate;
