const isTest = process.env.NODE_ENV === 'test';

module.exports = {
  // shared with database/setup.js so passwords are hashed the same way
  BCRYPT_COST: 12,
  // only checked at registration, so admin and demo accounts still work. It doesn't prove ownership;
  // that needs email verification.
  ALLOWED_EMAIL_DOMAIN: 'gju.edu.jo',

  // bcrypt only reads 72 bytes
  PASSWORD_MIN_LENGTH: 10,
  RECOVERY_CODES_LOW: 3,
  PASSWORD_MAX_BYTES: 72,

  // lock the account after this many failures, from any address (the per-IP limit is separate)
  LOCKOUT_FAILURES: 5,
  LOCKOUT_MINUTES: 15,

  SESSION_IDLE_MINUTES: 30,
  SESSION_MAX_HOURS: 8,
  PENDING_LOGIN_MINUTES: 5,

  // off in tests: the breach list needs the network, and admin tests would all hit the 2FA setup page
  settings: {
    checkBreachedPasswords: !isTest && process.env.HIBP_CHECK !== 'false',
    requireAdminTwoFactor: !isTest,
  },
};
