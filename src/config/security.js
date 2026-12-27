// shared by registration and database/setup.js, so passwords are hashed the same way
module.exports = {
  BCRYPT_COST: 12,
  // New accounts need a university address. Only registration checks it; the admin and demo students still log in.
  // It does not prove ownership: that needs an email verification link (see "Future improvements" in the README).
  ALLOWED_EMAIL_DOMAIN: 'gju.edu.jo',
};
