const path = require('path');
const express = require('express');
const { sessionMiddleware } = require('./config/session');
const { loadUser } = require('./middleware/auth');
const flash = require('./middleware/flash');
const { csrfLocals } = require('./middleware/csrf');
const homeRoutes = require('./routes/home.routes');
const authRoutes = require('./routes/auth.routes');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));

// Order matters: the other three need the session.
app.use(sessionMiddleware);
app.use(loadUser);
app.use(flash);
app.use(csrfLocals);

app.use('/', homeRoutes);
app.use('/', authRoutes);

// Keep these two last.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
