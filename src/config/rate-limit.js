const { rateLimit, MemoryStore } = require('express-rate-limit');

// Counts are kept in memory, so a server restart clears them.
const loginAttempts = new MemoryStore();

// Allows 5 failed logins per IP address in 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  store: loginAttempts,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  // A failed login is a redirect (status 302), which the library would count as
  // a success. The controller marks real successes instead.
  requestWasSuccessful: (req, res) => res.locals.loginSucceeded === true,
  handler: (req, res, next, options) => {
    next(Object.assign(new Error('Too many login attempts'), { status: options.statusCode }));
  },
});

module.exports = { loginLimiter, loginAttempts };
