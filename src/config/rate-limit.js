const { rateLimit, MemoryStore, ipKeyGenerator } = require('express-rate-limit');

// All limits in one place. Counts are in memory, so a restart clears them;
// more than one server would need a shared store like Redis.
const MINUTE = 60 * 1000;
const LIMITS = {
  login: { windowMs: 15 * MINUTE, limit: 5 }, // failed attempts
  register: { windowMs: 60 * MINUTE, limit: 10 },
  claim: { windowMs: 10 * MINUTE, limit: 10 },
  report: { windowMs: 60 * MINUTE, limit: 10 }, // suspicious reports
  upload: { windowMs: 10 * MINUTE, limit: 20 }, // item forms and claim photos
  profile: { windowMs: 15 * MINUTE, limit: 10 },
  photo: { windowMs: 15 * MINUTE, limit: 1500 }, // a page shows up to 12 pictures, so this is generous
  twoFactor: { windowMs: 15 * MINUTE, limit: 10 }, // code attempts, on top of the account lockout
  password: { windowMs: 15 * MINUTE, limit: 5 }, // change password
  // safety net for everything else; a student is counted alone, visitors per address and fewer
  member: { windowMs: 15 * MINUTE, limit: 600 },
  visitor: { windowMs: 15 * MINUTE, limit: 300 },
};

// off in tests (hundreds of requests from one address) except login; limiter tests set enabled = true
const settings = { enabled: process.env.NODE_ENV !== 'test' };

const stores = [];
function newStore() {
  const store = new MemoryStore();
  stores.push(store);
  return store;
}

// per account when logged in, else per IP: campus students share one address
const whoIsAsking = (req) => (req.user ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip)}`);

function limiter(name, { message, ...options } = {}) {
  return rateLimit({
    ...LIMITS[name],
    store: newStore(),
    keyGenerator: whoIsAsking,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => !settings.enabled,
    handler: (req, res, next, details) => {
      next(Object.assign(new Error(`Too many requests (${name})`), { status: details.statusCode, publicMessage: message }));
    },
    ...options,
  });
}

// A failed login is a 302, which the library counts as a success, so the controller marks real successes.
const loginAttempts = newStore();
const loginLimiter = rateLimit({
  ...LIMITS.login,
  store: loginAttempts,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.locals.loginSucceeded === true,
  handler: (req, res, next, details) => {
    next(Object.assign(new Error('Too many login attempts'), {
      status: details.statusCode,
      publicMessage: 'Too many failed login attempts. Try again in 15 minutes.',
    }));
  },
});

const WAIT = 'You are doing that too often. Wait a few minutes and try again.';
const registerLimiter = limiter('register', { message: 'Too many sign-ups from this address. Try again later.' });
const claimLimiter = limiter('claim', { message: 'You sent too many claims. Wait a few minutes and try again.' });
const reportLimiter = limiter('report', { message: 'You sent too many reports. Try again later.' });
const uploadLimiter = limiter('upload', { message: 'You uploaded too many photos. Wait a few minutes and try again.' });
const profileLimiter = limiter('profile', { message: WAIT });
const passwordLimiter = limiter('password', { message: 'Too many password attempts. Wait a few minutes and try again.' });
// before the code step nobody is logged in, so count per account being logged in to
const twoFactorLimiter = limiter('twoFactor', {
  message: 'Too many wrong codes. Wait a few minutes and try again.',
  keyGenerator: (req) => (req.session?.pendingLogin ? `pending:${req.session.pendingLogin.userId}` : whoIsAsking(req)),
});
// needs the session, to tell a student from a visitor
const memberLimiter = limiter('member', { message: WAIT });
const visitorLimiter = limiter('visitor', { message: WAIT });
// photos are served before the site limiter (a page of pictures must not use it up), so they have their own
const photoLimiter = limiter('photo', { message: WAIT });
const siteLimiter = (req, res, next) => (req.user ? memberLimiter : visitorLimiter)(req, res, next);

async function resetAllLimits() {
  await Promise.all(stores.map((store) => store.resetAll()));
}

module.exports = {
  LIMITS,
  settings,
  loginLimiter,
  loginAttempts,
  registerLimiter,
  claimLimiter,
  reportLimiter,
  uploadLimiter,
  profileLimiter,
  passwordLimiter,
  twoFactorLimiter,
  siteLimiter,
  photoLimiter,
  resetAllLimits,
};
