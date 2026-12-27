const path = require('path');
const express = require('express');
const env = require('./config/env');
const { sessionMiddleware } = require('./config/session');
const { loadUser } = require('./middleware/auth');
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
// Behind a hosting provider's proxy, the app sees the proxy's address and plain http. Trusting
// it gives the real client address (for the rate limits) and lets the secure cookie work.
if (env.isProduction) app.set('trust proxy', env.trustProxy);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.assign(app.locals, viewHelpers);

// First, so that every response has the headers: pages, static files and errors.
app.use(securityHeaders);
app.use(express.static(path.join(__dirname, 'public')));
// The phone library's own browser build, for formatting a number as it is typed. Only this
// one file is served, not the rest of node_modules.
const PHONE_BUNDLE = path.join(__dirname, '../node_modules/libphonenumber-js/bundle/libphonenumber-max.js');
// The date picker, served from here (no CDN), one file each.
const FLATPICKR_DIR = path.join(__dirname, '../node_modules/flatpickr/dist');
app.get('/vendor/flatpickr.min.js', (req, res) => res.sendFile(path.join(FLATPICKR_DIR, 'flatpickr.min.js'), { maxAge: '1d' }));
app.get('/vendor/flatpickr.min.css', (req, res) => res.sendFile(path.join(FLATPICKR_DIR, 'flatpickr.min.css'), { maxAge: '1d' }));
app.get('/vendor/libphonenumber-max.js', (req, res) => res.sendFile(PHONE_BUNDLE, { maxAge: '1d' }));
app.use(express.urlencoded({ extended: false }));

// Order matters: everything below needs the session.
app.use(sessionMiddleware);
app.use(loadUser);
app.use(photoRoutes);
// After the session is read, so a logged-in student is counted on their own. Below the photo
// routes, so a page full of pictures does not use up the allowance.
app.use(siteLimiter);
app.use(flash);
app.use(csrfLocals);
app.use(loadUnreadCount);
// Lets the navbar mark the current page.
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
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

// Keep these two last.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
