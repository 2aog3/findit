const path = require('path');
const dotenv = require('dotenv');

// Jest sets NODE_ENV=test, so tests read .env.test and never touch the real database.
const file = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, '../..', file), quiet: true });

const MIN_SECRET_LENGTH = 32;
const MIN_ADMIN_PASSWORD_LENGTH = 12;
const NEW_SECRET_COMMAND = "node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"";

// A secret copied from an example, or typed by hand, is easy to guess.
function weakSecretReason(secret) {
  if (secret.length < MIN_SECRET_LENGTH) return `is shorter than ${MIN_SECRET_LENGTH} characters`;
  if (new Set(secret).size < 10) return 'repeats too few different characters';
  if (/^(change|replace|your|example|todo|xxx|secret|password)/i.test(secret)) return 'looks like a placeholder';
  return null;
}

// Returns what is wrong with the settings, as a list of sentences (empty if all is well).
// Kept separate from loading, so it can be tested with made-up values.
function checkSettings({ sessionSecret, db }, { production }) {
  const problems = [];

  const weak = weakSecretReason(sessionSecret);
  if (weak) problems.push(`SESSION_SECRET ${weak}. Make one with: ${NEW_SECRET_COMMAND}`);

  if (production) {
    // The app only reads and writes rows. A root connection could also drop the whole database.
    if (db.user === 'root') problems.push('DB_USER is root. Use the limited user made by "npm run db:setup".');
    if (!db.password) problems.push('DB_PASSWORD is empty.');
  }
  return problems;
}

// For the admin account made by db:setup.
function adminPasswordProblem(password) {
  return !password || password.length < MIN_ADMIN_PASSWORD_LENGTH
    ? `ADMIN_PASSWORD must be at least ${MIN_ADMIN_PASSWORD_LENGTH} characters.`
    : null;
}

function required(name, { allowEmpty = false } = {}) {
  const value = process.env[name];
  if (value === undefined || (!allowEmpty && value === '')) {
    throw new Error(`Missing ${name} in ${file} (see .env.example)`);
  }
  return value;
}

const isProduction = process.env.NODE_ENV === 'production';

const env = {
  isProduction,
  port: Number(process.env.PORT) || 3000,
  // How many proxies (such as a hosting provider's load balancer) sit in front of the app.
  // Only used in production; see app.js.
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  sessionSecret: required('SESSION_SECRET'),
  db: {
    host: required('DB_HOST'),
    port: Number(required('DB_PORT')),
    user: required('DB_USER'),
    password: required('DB_PASSWORD', { allowEmpty: true }),
    database: required('DB_NAME'),
    // Encrypt the connection to the database. Switch it on when the database is on another
    // machine (a hosted database); on the same computer it is not needed.
    ...(process.env.DB_SSL === 'true' && { ssl: { rejectUnauthorized: true } }),
    // MySQL 8 asks a new user to log in with caching_sha2_password. Over a connection that is
    // not encrypted, the driver refuses that unless this is set. Only for a database on this
    // computer or on a private network, such as the one the CI tests start. Not for production.
    ...(process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' && { allowPublicKeyRetrieval: true }),
  },
  // Only "npm run db:setup" uses this one: it needs the right to create databases, tables and
  // users. The running app never does. The default is XAMPP's own root account.
  dbAdmin: {
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD ?? '',
  },
  // Where the app's database user may connect from (see database/setup.js).
  dbUserHost: process.env.DB_USER_HOST || 'localhost',
};

// Refuse to start with unsafe settings, and say everything that is wrong at once.
const problems = checkSettings(env, { production: isProduction });
if (problems.length > 0) {
  throw new Error(`Unsafe settings in ${file}:\n - ${problems.join('\n - ')}`);
}

module.exports = env;
module.exports.checkSettings = checkSettings;
module.exports.adminPasswordProblem = adminPasswordProblem;
