// Shared by registration and database/setup.js, so every password is hashed the same way.
module.exports = {
  BCRYPT_COST: 12,
  // New accounts must use a university address. Only registration checks it: the admin
  // and the demo students were created without it and still log in.
  // This is not proof of ownership: that needs an email verification link (see "Future improvements" in the README).
  ALLOWED_EMAIL_DOMAIN: 'gju.edu.jo',
};
