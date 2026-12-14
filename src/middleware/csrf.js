const crypto = require('crypto');

// Views call csrfToken() inside a form. The token is only created then, so pages
// without a form do not create a session.
function csrfLocals(req, res, next) {
  res.locals.csrfToken = () => {
    req.session.csrfToken ??= crypto.randomBytes(32).toString('hex');
    return req.session.csrfToken;
  };
  next();
}

// Add to every POST route. On multipart forms it must come after multer,
// because req.body is empty until multer has read the form.
function verifyCsrf(req, res, next) {
  const expected = Buffer.from(req.session.csrfToken || '');
  const received = Buffer.from(String(req.body?._csrf || ''));

  // timingSafeEqual needs equal lengths, and takes the same time for any mismatch.
  const valid = expected.length > 0
    && expected.length === received.length
    && crypto.timingSafeEqual(expected, received);

  if (!valid) return next(Object.assign(new Error('Invalid CSRF token'), { status: 403 }));
  return next();
}

module.exports = { csrfLocals, verifyCsrf };
