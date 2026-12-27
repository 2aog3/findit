const MESSAGES = {
  403: 'You are not allowed to do that.',
  404: 'We could not find that page.',
  429: 'Too many requests. Wait a few minutes and try again.',
  500: 'Something went wrong on our side.',
};

function notFound(req, res) {
  res.status(404).render('error', { title: 'Not found', status: 404, message: MESSAGES[404] });
}

// Express recognizes an error handler by its four parameters, so keep "next".
function errorHandler(error, req, res, next) {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  if (res.headersSent) return next(error);

  res.status(status).render('error', {
    title: 'Error',
    status,
    // Never show internal error details to the visitor. A message set by our own code
    // (publicMessage) is written for people, so it is safe to show.
    message: error.publicMessage || MESSAGES[status] || 'The request could not be processed.',
  });
}

module.exports = { notFound, errorHandler };
