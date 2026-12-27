const mysql = require('mysql2/promise');
const env = require('./env');
const STRICT_MODE = require('./sql-mode');

const pool = mysql.createPool({
  ...env.db,
  charset: 'utf8mb4',
  // DATE as 'YYYY-MM-DD' text, so a time zone can't shift the day
  dateStrings: ['DATE'],
  connectionLimit: 10,
});

pool.on('connection', (connection) => {
  connection.query(STRICT_MODE);
});

module.exports = pool;
