const { ALLOWED_EMAIL_DOMAIN } = require('../config/security');
const { z, asText, formErrors } = require('./schema');
const { validateName } = require('./name.validator');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVALID_EMAIL = 'Enter a valid email address.';

function normalizeEmail(value) {
  return asText(value).trim().toLowerCase();
}

// The password is a parameter because "confirm" is checked against it.
const accountSchema = (password) => z.object({
  email: z.string()
    .max(150, INVALID_EMAIL)
    .regex(EMAIL_PATTERN, INVALID_EMAIL)
    // One @ only (the pattern), so this is the whole domain, not name@gju.edu.jo.example.com.
    .endsWith(`@${ALLOWED_EMAIL_DOMAIN}`, `Use your GJU email address (ending in @${ALLOWED_EMAIL_DOMAIN}).`),
  password: z.string()
    .min(8, 'Password must be at least 8 characters.')
    // bcrypt ignores everything after 72 bytes (not characters).
    .refine((value) => Buffer.byteLength(value) <= 72, 'Password is too long (72 bytes at most).'),
  confirm_password: z.string().refine((value) => value === password, 'The passwords do not match.'),
});

const loginSchema = z.object({
  email: z.string().min(1, 'Enter your email and password.'),
  password: z.string().min(1, 'Enter your email and password.'),
});

function validateRegistration(body = {}) {
  const { values: names, errors: nameErrors } = validateName(body);
  const values = { ...names, email: normalizeEmail(body.email) };
  const password = asText(body.password);

  // The name has its own schema (it is shared with the profile page); its messages come first.
  const fields = { email: values.email, password, confirm_password: asText(body.confirm_password) };
  return { values, password, errors: [...nameErrors, ...formErrors(accountSchema(password), fields)] };
}

function validateLogin(body = {}) {
  const values = { email: normalizeEmail(body.email) };
  const password = asText(body.password);
  return { values, password, errors: formErrors(loginSchema, { ...values, password }) };
}

module.exports = { validateRegistration, validateLogin };
