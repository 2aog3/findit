const readSql = require('./read-sql');

async function column(connection, name, table = 'items') {
  // The names are our own constants, never user input.
  const [rows] = await connection.query(`SHOW COLUMNS FROM ${table} LIKE '${name}'`);
  return rows[0];
}

// ALTER TABLE cannot be rolled back, so a run that stopped half way must be able to finish.
// "ADD COLUMN IF NOT EXISTS" does that in MariaDB only, so the columns that are missing are
// found first and added here, which works on MySQL too.
async function addMissingColumns(connection, columns) {
  for (const [name, definition] of columns) {
    if (!(await column(connection, name))) {
      await connection.query(`ALTER TABLE items ADD COLUMN ${name} ${definition}`);
    }
  }
}

// Brings an older database up to date. schema.sql creates missing tables but
// never changes existing ones. The connection needs multipleStatements.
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

  // The campus column keeps its default only while 002 is unfinished.
  const campus = await column(connection, 'campus');
  if (!campus || campus.Default !== null) {
    await addMissingColumns(connection, [['campus', "VARCHAR(30) NOT NULL DEFAULT 'Main Campus' AFTER color"]]);
    await connection.query(readSql('migrations/002_campus.sql'));
    changed = true;
  }

  // Jabal Amman rooms such as SI202 are one character longer than H202.
  if ((await column(connection, 'room')).Type === 'char(4)') {
    await connection.query(readSql('migrations/003_longer_room.sql'));
    changed = true;
  }

  // Phone numbers and claim photos arrived together, so one column stands for both.
  if (!(await column(connection, 'phone', 'users'))) {
    await connection.query(readSql('migrations/004_phone_and_proof_photo.sql'));
    changed = true;
  }

  // The old single name column is still there.
  if (await column(connection, 'name', 'users')) {
    await connection.query(readSql('migrations/005_split_names.sql'));
    changed = true;
  }

  // The index that serves the unread count in the navbar.
  const [indexes] = await connection.query("SHOW INDEX FROM notifications WHERE Key_name = 'idx_notifications_user_read'");
  if (indexes.length === 0) {
    await connection.query(readSql('migrations/006_notification_index.sql'));
    changed = true;
  }

  // The date an item was returned (the admin dashboard counts them per month).
  if (!(await column(connection, 'returned_at'))) {
    await connection.query(readSql('migrations/007_returned_at.sql'));
    changed = true;
  }

  return changed;
}

module.exports = migrate;
