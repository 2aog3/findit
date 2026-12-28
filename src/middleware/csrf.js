const crypto = require('crypto');

// token is made only when a form asks, so pages without forms start no session
function csrfLocals(req, res, next) {
  res.locals.csrfToken = () => {
    req.session.csrfToken ??= crypto.randomBytes(32).toString('hex');
    return req.session.csrfToken;
  };
  next();
}

// add to every POST route; on multipart forms after multer, since req.body is empty before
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
