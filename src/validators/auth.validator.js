const { ALLOWED_EMAIL_DOMAIN } = require('../config/security');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// A form field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value : '';
}

function normalizeEmail(value) {
  return text(value).trim().toLowerCase();
}

function validateRegistration(body = {}) {
  const values = { name: text(body.name).trim(), email: normalizeEmail(body.email) };
  const password = text(body.password);
  const errors = [];

  if (!values.name) errors.push('Enter your name.');
  else if (values.name.length > 100) errors.push('Name must be 100 characters or fewer.');

  if (values.email.length > 150 || !EMAIL_PATTERN.test(values.email)) {
    errors.push('Enter a valid email address.');
  } else if (!values.email.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
    // The pattern allows one @ only, so this is the whole domain, not a longer one
    // such as name@gju.edu.jo.example.com.
    errors.push(`Use your GJU email address (ending in @${ALLOWED_EMAIL_DOMAIN}).`);
  }

  if (password.length < 8) errors.push('Password must be at least 8 characters.');
  // bcrypt ignores everything after 72 bytes (not characters).
  else if (Buffer.byteLength(password) > 72) errors.push('Password is too long (72 bytes at most).');

  if (password !== text(body.confirm_password)) errors.push('The passwords do not match.');

  return { values, password, errors };
}

function validateLogin(body = {}) {
  const values = { email: normalizeEmail(body.email) };
  const password = text(body.password);
  const errors = [];

  if (!values.email || !password) errors.push('Enter your email and password.');

  return { values, password, errors };
}

module.exports = { validateRegistration, validateLogin };
