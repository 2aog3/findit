// Creates the dev and test databases, their tables and the admin account.
// Safe to run again. "npm run db:setup -- --reset" drops both databases first.
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const env = require('../src/config/env');
const { adminPasswordProblem } = require('../src/config/env');
const STRICT_MODE = require('../src/config/sql-mode');
const { BCRYPT_COST } = require('../src/config/security');
const readSql = require('./read-sql');
const migrate = require('./migrate');

const TEST_DATABASE = `${env.db.database}_test`;

async function createDatabase(connection, name, reset) {
  // Database names cannot be ? placeholders, so check the name before using it.
  if (!/^\w+$/.test(name)) throw new Error(`Invalid database name: ${name}`);
  if (reset) await connection.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${name}\` CHARACTER SET utf8mb4`);
  await connection.query(`USE \`${name}\``);
  await connection.query(readSql('schema.sql'));
  if (await migrate(connection)) console.log(`Database ${name}: upgraded.`);
  console.log(`Database ${name} is ready.`);
}

// The app connects as its own user, which can read and write rows and nothing else: it cannot
// create or drop tables, grant rights, or look at other databases. If the app has a bug or
// is attacked, this is what limits the damage. CREATE TEMPORARY TABLES is only for the tests
// of the database upgrade code.
const APP_PRIVILEGES = 'SELECT, INSERT, UPDATE, DELETE, CREATE TEMPORARY TABLES';

async function createAppUser(connection, databases) {
  const { user, password } = env.db;
  if (user === 'root') {
    return console.log('DB_USER is root, so no limited user was made. Set DB_USER and DB_PASSWORD (see .env.example).');
  }
  if (!password) throw new Error('Set DB_PASSWORD in .env: the limited database user needs one.');

  // The values go through mysql2's escaping, which writes them as quoted strings.
  const account = [user, env.dbUserHost];
  await connection.query('CREATE USER IF NOT EXISTS ?@? IDENTIFIED BY ?', [...account, password]);
  // Also when the user already exists: .env is the source of truth for the password.
  await connection.query('ALTER USER ?@? IDENTIFIED BY ?', [...account, password]);
  // Removing the old grants first means a rerun also takes away any right that is no longer listed.
  await connection.query('REVOKE ALL PRIVILEGES, GRANT OPTION FROM ?@?', account);
  for (const name of databases) {
    await connection.query(`GRANT ${APP_PRIVILEGES} ON ??.* TO ?@?`, [name, ...account]);
  }
  console.log(`Database user ${user}@${env.dbUserHost} can ${APP_PRIVILEGES.toLowerCase()} on ${databases.join(' and ')}.`);
}

async function createAdmin(connection) {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (!email) throw new Error('Set ADMIN_EMAIL in .env');

  const [rows] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
  if (rows.length > 0) return console.log(`Admin ${email} already exists.`);
  // Only checked when the account is created: an existing admin keeps their password.
  const problem = adminPasswordProblem(password);
  if (problem) throw new Error(problem);

  await connection.execute(
    "INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')",
    ['Admin', '', email, await bcrypt.hash(password, BCRYPT_COST)],
  );
  console.log(`Admin ${email} created.`);
}

async function main() {
  const reset = process.argv.includes('--reset');
  const { database, ...server } = env.db;
  // The admin account of the database server, not the limited user the app runs as.
  const connection = await mysql.createConnection({
    ...server, ...env.dbAdmin, multipleStatements: true,
  });

  try {
    await connection.query(STRICT_MODE);
    await createDatabase(connection, TEST_DATABASE, reset);
    await createDatabase(connection, database, reset);
    const seed = readSql('seed.sql');
    if (seed) await connection.query(seed);
    await createAppUser(connection, [TEST_DATABASE, database]);
    await createAdmin(connection);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  const denied = error.code === 'ER_ACCESS_DENIED_ERROR'
    ? ` Check DB_ADMIN_USER and DB_ADMIN_PASSWORD in .env (now "${env.dbAdmin.user}").`
    : '';
  console.error(`Database setup failed: ${error.message || error.code}${denied}`);
  process.exitCode = 1;
});
