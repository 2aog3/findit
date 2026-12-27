const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db');
const env = require('./env');

const SESSION_COOKIE = 'findit.sid';
const { SESSION_IDLE_MINUTES } = require('./security');

const IDLE_MS = SESSION_IDLE_MINUTES * 60 * 1000;

// sessions live in the database, so a restart logs nobody out (table: database/schema.sql)
const sessionStore = new MySQLStore({ createDatabaseTable: false }, pool);

const sessionMiddleware = session({
  name: SESSION_COOKIE,
  secret: env.sessionSecret,
  store: sessionStore,
  resave: false,
  // no row until there is something to remember
  saveUninitialized: false,
  // every request restarts the idle clock (the longest a session can live is checked in loadUser)
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    // HTTPS only when the site is served over HTTPS; needs "trust proxy" (app.js) behind a proxy
    secure: env.secureCookies,
    maxAge: IDLE_MS,
  },
});

module.exports = { sessionMiddleware, sessionStore, SESSION_COOKIE };
