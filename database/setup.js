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
  const connection = await mysql.createConnection({ ...server, multipleStatements: true });

  try {
    await connection.query(STRICT_MODE);
    await createDatabase(connection, TEST_DATABASE, reset);
    await createDatabase(connection, database, reset);
    const seed = readSql('seed.sql');
    if (seed) await connection.query(seed);
    await createAdmin(connection);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Database setup failed: ${error.message || error.code}`);
  process.exitCode = 1;
});
