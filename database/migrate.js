const readSql = require('./read-sql');

// Brings an older database up to date. schema.sql creates missing tables but
// never changes existing ones. The connection needs multipleStatements.
async function migrate(connection) {
  const [oldColumn] = await connection.query("SHOW COLUMNS FROM items LIKE 'location'");
  if (oldColumn.length === 0) return false;
  await connection.query(readSql('migrations/001_gju_locations.sql'));
  return true;
}

module.exports = migrate;
