const path = require('path');
const express = require('express');
const { sessionMiddleware } = require('./config/session');
const { loadUser } = require('./middleware/auth');
const flash = require('./middleware/flash');
const { csrfLocals } = require('./middleware/csrf');
const homeRoutes = require('./routes/home.routes');
const authRoutes = require('./routes/auth.routes');
const itemRoutes = require('./routes/item.routes');
const profileRoutes = require('./routes/profile.routes');
const claimRoutes = require('./routes/claim.routes');
const photoRoutes = require('./routes/photo.routes');
const viewHelpers = require('./config/view-helpers');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
Object.assign(app.locals, viewHelpers);

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));

// Order matters: everything below needs the session.
app.use(sessionMiddleware);
app.use(loadUser);
app.use(photoRoutes);
app.use(flash);
app.use(csrfLocals);
// Lets the navbar mark the current page.
app.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});

app.use('/', homeRoutes);
app.use('/', authRoutes);
app.use('/', itemRoutes);
app.use('/', claimRoutes);
app.use('/', profileRoutes);

// Keep these two last.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
