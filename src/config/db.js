const mysql = require('mysql2/promise');
const env = require('./env');
const STRICT_MODE = require('./sql-mode');

const pool = mysql.createPool({
  ...env.db,
  charset: 'utf8mb4',
  // Return DATE columns as 'YYYY-MM-DD' strings, so time zones cannot shift the day.
  dateStrings: ['DATE'],
  connectionLimit: 10,
});

// Runs once for each new connection, before its first query.
pool.on('connection', (connection) => {
  connection.query(STRICT_MODE);
});

module.exports = pool;
