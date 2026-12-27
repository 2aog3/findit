const { rateLimit, MemoryStore, ipKeyGenerator } = require('express-rate-limit');

// Every limit lives here, so they can be read and changed in one place. Counts are kept in
// memory, so a server restart clears them (fine for one server; several would need a shared
// store such as Redis).
const MINUTE = 60 * 1000;
const LIMITS = {
  login: { windowMs: 15 * MINUTE, limit: 5 }, // failed attempts only
  register: { windowMs: 60 * MINUTE, limit: 10 },
  claim: { windowMs: 10 * MINUTE, limit: 10 },
  report: { windowMs: 60 * MINUTE, limit: 10 }, // "report as suspicious"
  upload: { windowMs: 10 * MINUTE, limit: 20 }, // item forms and claim proof photos
  profile: { windowMs: 15 * MINUTE, limit: 10 },
  // A safety net for everything else. A logged-in student is counted on their own; visitors
  // only reach a few pages, so they get a smaller allowance per address.
  member: { windowMs: 15 * MINUTE, limit: 600 },
  visitor: { windowMs: 15 * MINUTE, limit: 300 },
};

// Tests make hundreds of requests from one address, so the limits below are off while they
// run, except the login one. The limiter tests switch them on with settings.enabled = true.
const settings = { enabled: process.env.NODE_ENV !== 'test' };

const stores = [];
function newStore() {
  const store = new MemoryStore();
  stores.push(store);
  return store;
}

// Counted per account when logged in, otherwise per IP address. Students on the campus
// network share one address, so a logged-in student must not be counted with the others.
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

// Failed logins per IP address. A failed login is a redirect (status 302), which the library
// would count as a success, so the controller marks real successes instead.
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
// Runs after the session is loaded, so it can tell a student from a visitor.
const memberLimiter = limiter('member', { message: WAIT });
const visitorLimiter = limiter('visitor', { message: WAIT });
const siteLimiter = (req, res, next) => (req.user ? memberLimiter : visitorLimiter)(req, res, next);

// For tests: forget every count.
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
  siteLimiter,
  resetAllLimits,
};
