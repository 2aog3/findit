const MESSAGES = {
  403: 'You are not allowed to do that.',
  404: 'We could not find that page.',
  429: 'Too many requests. Wait a few minutes and try again.',
  500: 'Something went wrong on our side.',
};

// the heading and tab title, in words
const TITLES = {
  403: 'Not allowed',
  404: 'Page not found',
  429: 'Too many requests',
  500: 'Something went wrong',
};

function notFound(req, res) {
  res.status(404).render('error', { title: TITLES[404], status: 404, message: MESSAGES[404] });
}

// Express spots an error handler by its 4 parameters, so keep `next`
function errorHandler(error, req, res, next) {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  if (res.headersSent) return next(error);

  res.status(status).render('error', {
    title: TITLES[status] || 'That did not work',
    status,
    // never show internals; publicMessage is written by us for people, so it is safe
    message: error.publicMessage || MESSAGES[status] || 'The request could not be processed.',
  });
}

module.exports = { notFound, errorHandler };
