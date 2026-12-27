const path = require('path');
const dotenv = require('dotenv');

// Jest sets NODE_ENV=test, so tests read .env.test and never touch the real database.
const file = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, '../..', file), quiet: true });

function required(name, { allowEmpty = false } = {}) {
  const value = process.env[name];
  if (value === undefined || (!allowEmpty && value === '')) {
    throw new Error(`Missing ${name} in ${file} (see .env.example)`);
  }
  return value;
}

module.exports = {
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3000,
  sessionSecret: required('SESSION_SECRET'),
  db: {
    host: required('DB_HOST'),
    port: Number(required('DB_PORT')),
    user: required('DB_USER'),
    password: required('DB_PASSWORD', { allowEmpty: true }),
    database: required('DB_NAME'),
  },
};
