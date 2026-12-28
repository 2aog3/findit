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
// behind a host's proxy, trust it to get the real client IP (rate limits) and secure cookies
if (env.isProduction) app.set('trust proxy', env.trustProxy);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.assign(app.locals, viewHelpers);

// first, so every response gets the headers, errors included
app.use(securityHeaders);
// health check: no session, no login, nothing private
app.get('/healthz', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.type('text').send('ok');
  } catch (error) {
    res.status(503).type('text').send('database unavailable');
  }
});
app.use(express.static(path.join(__dirname, 'public')));
// serve just this file, not all of node_modules
const PHONE_DIR = path.join(__dirname, '../node_modules/libphonenumber-js/bundle');
// served locally, no CDN
const FLATPICKR_DIR = path.join(__dirname, '../node_modules/flatpickr/dist');
// with a root, a dot folder above the project (~/.something/findit) is not refused as a hidden file
const vendor = (root, file) => (req, res) => res.sendFile(file, { root, maxAge: '1d' });
app.get('/vendor/flatpickr.min.js', vendor(FLATPICKR_DIR, 'flatpickr.min.js'));
app.get('/vendor/flatpickr.min.css', vendor(FLATPICKR_DIR, 'flatpickr.min.css'));
app.get('/vendor/libphonenumber-max.js', vendor(PHONE_DIR, 'libphonenumber-max.js'));
app.use(express.urlencoded({ extended: false }));

// order matters: everything below needs the session
app.use(sessionMiddleware);
app.use(loadUser);
// before photo routes: their error page has a log out form, which needs a token
app.use(csrfLocals);
app.use(photoRoutes);
// after the session (to count each student) and after photos (so pictures don't use up the limit)
app.use(siteLimiter);
app.use(flash);
app.use(loadUnreadCount);
app.use(requireAdminTwoFactor);
app.use((req, res, next) => {
  res.locals.appUrl = env.appUrl;
  res.locals.contactEmail = env.contactEmail;
  next();
});
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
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

// keep last: these only catch what nothing above handled
app.use(notFound);
app.use(errorHandler);

module.exports = app;
