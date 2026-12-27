const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const pool = require('./db');
const env = require('./env');

const SESSION_COOKIE = 'findit.sid';
const TWO_HOURS = 2 * 60 * 60 * 1000;

// Sessions live in the database, so restarting the server does not log anyone out.
// The store reuses our pool; the table comes from database/schema.sql.
const sessionStore = new MySQLStore({ createDatabaseTable: false }, pool);

const sessionMiddleware = session({
  name: SESSION_COOKIE,
  secret: env.sessionSecret,
  store: sessionStore,
  resave: false,
  // Visitors get no session row until there is something to remember.
  saveUninitialized: false,
  // Each request restarts the clock: you are logged out after 2 idle hours.
  rolling: true,
  cookie: {
    httpOnly: true, // JavaScript on the page cannot read it
    sameSite: 'lax',
    // Only sent over HTTPS in production. Needs "trust proxy" (app.js) behind a proxy.
    secure: env.isProduction,
    maxAge: TWO_HOURS,
  },
});

module.exports = { sessionMiddleware, sessionStore, SESSION_COOKIE };
