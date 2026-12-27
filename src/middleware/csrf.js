const crypto = require('crypto');

// Views call csrfToken() in a form. The token is made only then, so pages without forms start no session.
function csrfLocals(req, res, next) {
  res.locals.csrfToken = () => {
    req.session.csrfToken ??= crypto.randomBytes(32).toString('hex');
    return req.session.csrfToken;
  };
  next();
}

// Add to every POST route. On multipart forms it goes after multer: req.body is empty before that.
function verifyCsrf(req, res, next) {
  const expected = Buffer.from(req.session.csrfToken || '');
  const received = Buffer.from(String(req.body?._csrf || ''));

  // timingSafeEqual needs equal lengths
  const valid = expected.length > 0
    && expected.length === received.length
    && crypto.timingSafeEqual(expected, received);

  if (!valid) return next(Object.assign(new Error('Invalid CSRF token'), { status: 403 }));
  return next();
}

module.exports = { csrfLocals, verifyCsrf };
