const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db');
const env = require('./env');

const SESSION_COOKIE = 'findit.sid';
const TWO_HOURS = 2 * 60 * 60 * 1000;

// sessions live in the database, so a restart logs nobody out (table: database/schema.sql)
const sessionStore = new MySQLStore({ createDatabaseTable: false }, pool);

const sessionMiddleware = session({
  name: SESSION_COOKIE,
  secret: env.sessionSecret,
  store: sessionStore,
  resave: false,
  // no row until there is something to remember
  saveUninitialized: false,
  // every request restarts the 2 hour idle clock
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    // HTTPS only in production; needs "trust proxy" (app.js) behind a proxy
    secure: env.isProduction,
    maxAge: TWO_HOURS,
  },
});

module.exports = { sessionMiddleware, sessionStore, SESSION_COOKIE };
