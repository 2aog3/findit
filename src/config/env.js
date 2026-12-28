const path = require('path');
const dotenv = require('dotenv');

// tests read .env.test so they never touch the real database
const file = process.env.NODE_ENV === 'test' ? '.env.test' : '.env';
dotenv.config({ path: path.join(__dirname, '../..', file), quiet: true });

const MIN_SECRET_LENGTH = 32;
const MIN_ADMIN_PASSWORD_LENGTH = 12;
const NEW_SECRET_COMMAND = "node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"";

function weakSecretReason(secret) {
  if (secret.length < MIN_SECRET_LENGTH) return `is shorter than ${MIN_SECRET_LENGTH} characters`;
  if (new Set(secret).size < 10) return 'repeats too few different characters';
  if (/^(change|replace|your|example|todo|xxx|secret|password)/i.test(secret)) return 'looks like a placeholder';
  return null;
}

// separate from loading, so tests can feed it values
function checkSettings({ sessionSecret, db }, { production }) {
  const problems = [];

  const weak = weakSecretReason(sessionSecret);
  if (weak) problems.push(`SESSION_SECRET ${weak}. Make one with: ${NEW_SECRET_COMMAND}`);

  if (production) {
    // a root connection could drop the whole database; the app only needs rows
    if (db.user === 'root') problems.push('DB_USER is root. Use the limited user made by "npm run db:setup".');
    if (!db.password) problems.push('DB_PASSWORD is empty.');
  }
  return problems;
}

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
  // defaults to production. Set SECURE_COOKIES=false for Docker on plain http,
  // or the cookie never comes back.
  secureCookies: process.env.SECURE_COOKIES ? process.env.SECURE_COOKIES === 'true' : isProduction,
  port: Number(process.env.PORT) || 3000,
  // empty means the Privacy page points to the GitHub repository
  contactEmail: (process.env.CONTACT_EMAIL || '').trim(),
  // for link previews, which need a full address. Never taken from the Host header, which can be forged.
  appUrl: /^https?:\/\/[^\s/]+\/?$/.test(process.env.APP_URL || '') ? process.env.APP_URL.replace(/\/$/, '') : '',
  // number of proxies in front, 1 for a host's load balancer (production only)
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  sessionSecret: required('SESSION_SECRET'),
  db: {
    host: required('DB_HOST'),
    port: Number(required('DB_PORT')),
    user: required('DB_USER'),
    password: required('DB_PASSWORD', { allowEmpty: true }),
    database: required('DB_NAME'),
    // encrypt the connection when the database is on another machine
    ...(process.env.DB_SSL === 'true' && { ssl: { rejectUnauthorized: true } }),
    // MySQL 8 needs this without TLS (CI). Only for a local or private database, never production.
    ...(process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' && { allowPublicKeyRetrieval: true }),
  },
  // only db:setup uses this, to create databases, tables and the app user
  dbAdmin: {
    user: process.env.DB_ADMIN_USER || 'root',
    password: process.env.DB_ADMIN_PASSWORD ?? '',
  },
  dbUserHost: process.env.DB_USER_HOST || 'localhost',
};

const problems = checkSettings(env, { production: isProduction });
if (problems.length > 0) {
  throw new Error(`Unsafe settings in ${file}:\n - ${problems.join('\n - ')}`);
}

module.exports = env;
module.exports.checkSettings = checkSettings;
module.exports.adminPasswordProblem = adminPasswordProblem;
