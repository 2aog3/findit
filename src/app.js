const path = require('path');
const express = require('express');
const homeRoutes = require('./routes/home.routes');
const { notFound, errorHandler } = require('./middleware/errors');

const app = express();

app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: false }));

app.use('/', homeRoutes);

// Keep these two last.
app.use(notFound);
app.use(errorHandler);

module.exports = app;
