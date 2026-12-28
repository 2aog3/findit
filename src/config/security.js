const isTest = process.env.NODE_ENV === 'test';

module.exports = {
  // shared by registration and database/setup.js, so passwords are hashed the same way
  BCRYPT_COST: 12,
  // New accounts need a university address. Only registration checks it; the admin and demo students still log in.
  // It does not prove ownership: that needs an email verification link (see "Future improvements" in the README).
  ALLOWED_EMAIL_DOMAIN: 'gju.edu.jo',

  // Passwords: long enough, not a well-known one, not the email. bcrypt only reads 72 bytes.
  PASSWORD_MIN_LENGTH: 10,
  // warn when this many two-factor recovery codes, or fewer, are left
  RECOVERY_CODES_LOW: 3,
  PASSWORD_MAX_BYTES: 72,

  // After this many failed logins in a row an account is locked, whatever address they come from.
  // The per-IP limit (config/rate-limit.js) is separate.
  LOCKOUT_FAILURES: 5,
  LOCKOUT_MINUTES: 15,

  // A session ends after this long without a request, and in any case this long after login.
  SESSION_IDLE_MINUTES: 30,
  SESSION_MAX_HOURS: 8,
  // Between the password and the two-factor code
  PENDING_LOGIN_MINUTES: 5,

  // Switches that tests turn on one by one. Off in tests: the real checks need the network (the breach
  // list) or would put every admin test behind a two-factor setup page.
  settings: {
    checkBreachedPasswords: !isTest && process.env.HIBP_CHECK !== 'false',
    requireAdminTwoFactor: !isTest,
  },
};
