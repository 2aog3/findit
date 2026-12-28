const path = require('path');
const express = require('express');
const env = require('./config/env');
const pool = require('./config/db');
const { sessionMiddleware } = require('./config/session');
const { loadUser, requireAdminTwoFactor } = require('./middleware/auth');
const flash = require('./middleware/flash');
const { csrfLocals } = require('./middleware/csrf');
const homeRoutes = require('./routes/home.routes');
const authRoutes = require('./routes/auth.routes');
const itemRoutes = require('./routes/item.routes');
const profileRoutes = require('./routes/profile.routes');
const claimRoutes = require('./routes/claim.routes');
const notificationRoutes = require('./routes/notification.routes');
const reportRoutes = require('./routes/report.routes');
const adminRoutes = require('./routes/admin.routes');
const { loadUnreadCount } = require('./middleware/notifications');
const photoRoutes = require('./routes/photo.routes');
const viewHelpers = require('./config/view-helpers');
const { notFound, errorHandler } = require('./middleware/errors');
const { siteLimiter } = require('./config/rate-limit');
const securityHeaders = require('./middleware/security-headers');

const app = express();

app.disable('x-powered-by');
// behind a host's proxy the app sees the proxy's address and plain http; trusting it gives the real client address (rate limits) and secure cookies
if (env.isProduction) app.set('trust proxy', env.trustProxy);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.assign(app.locals, viewHelpers);

// first, so every response has the headers (pages, static files, errors)
app.use(securityHeaders);
// for the Docker health check and uptime monitors: no session, no login, nothing private
app.get('/healthz', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.type('text').send('ok');
  } catch (error) {
    res.status(503).type('text').send('database unavailable');
  }
});
app.use(express.static(path.join(__dirname, 'public')));
// the phone library's browser build, for formatting while typing; only this file is served, not node_modules
const PHONE_BUNDLE = path.join(__dirname, '../node_modules/libphonenumber-js/bundle/libphonenumber-max.js');
// date picker, served locally (no CDN)
const FLATPICKR_DIR = path.join(__dirname, '../node_modules/flatpickr/dist');
app.get('/vendor/flatpickr.min.js', (req, res) => res.sendFile(path.join(FLATPICKR_DIR, 'flatpickr.min.js'), { maxAge: '1d' }));
app.get('/vendor/flatpickr.min.css', (req, res) => res.sendFile(path.join(FLATPICKR_DIR, 'flatpickr.min.css'), { maxAge: '1d' }));
app.get('/vendor/libphonenumber-max.js', (req, res) => res.sendFile(PHONE_BUNDLE, { maxAge: '1d' }));
app.use(express.urlencoded({ extended: false }));

// order matters: everything below needs the session
app.use(sessionMiddleware);
app.use(loadUser);
// before the photo routes: their error page shows the navbar, whose log out form needs a token
app.use(csrfLocals);
app.use(photoRoutes);
// after the session, so a student is counted alone; below the photo routes so a page of pictures does not use it up
app.use(siteLimiter);
app.use(flash);
app.use(loadUnreadCount);
app.use(requireAdminTwoFactor);
// read on each request, so tests can change them
app.use((req, res, next) => {
  res.locals.appUrl = env.appUrl;
  res.locals.contactEmail = env.contactEmail;
  next();
});
// lets the navbar mark the current page
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  // for the page title of page 2 and on
  res.locals.pageNumber = Number(req.query.page) > 1 ? Math.floor(Number(req.query.page)) : 0;
  res.locals.currentType = typeof req.query.type === 'string' ? req.query.type : '';
  next();
});

app.use('/', homeRoutes);
app.use('/', authRoutes);
app.use('/', itemRoutes);
app.use('/', claimRoutes);
app.use('/', reportRoutes);
app.use('/', notificationRoutes);
app.use('/', profileRoutes);
app.use('/admin', adminRoutes);

// keep these last
app.use(notFound);
app.use(errorHandler);

module.exports = app;
