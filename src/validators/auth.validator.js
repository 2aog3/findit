const { ALLOWED_EMAIL_DOMAIN } = require('../config/security');
const { z, asText, formErrors } = require('./schema');
const { validateName } = require('./name.validator');
const { passwordSchema } = require('./password.validator');

// Only letters, digits and . _ + - before the @: other characters such as ? and & would change what a
// mailto: link does when someone clicks the address.
const EMAIL_PATTERN = /^[a-z0-9._+-]+@[^\s@]+\.[^\s@]+$/i;
const INVALID_EMAIL = 'Enter a valid email address.';

function normalizeEmail(value) {
  return asText(value).trim().toLowerCase();
}

const emailSchema = z.object({
  email: z.string()
    .max(150, INVALID_EMAIL)
    .regex(EMAIL_PATTERN, INVALID_EMAIL)
    // one @ only, so this is the whole domain and not name@gju.edu.jo.example.com
    .endsWith(`@${ALLOWED_EMAIL_DOMAIN}`, `Use your GJU email address (ending in @${ALLOWED_EMAIL_DOMAIN}).`),
});

const loginSchema = z.object({
  email: z.string().min(1, 'Enter your email and password.'),
  password: z.string().min(1, 'Enter your email and password.'),
});

function validateRegistration(body = {}) {
  const { values: names, errors: nameErrors } = validateName(body);
  const values = { ...names, email: normalizeEmail(body.email) };
  const password = asText(body.password);

  // name, email and password each have their own schema (the profile page shares two); messages show in form order
  const errors = [
    ...nameErrors,
    ...formErrors(emailSchema, { email: values.email }),
    ...formErrors(passwordSchema(values.email, password), { password, confirm_password: asText(body.confirm_password) }),
  ];
  return { values, password, errors };
}

function validateLogin(body = {}) {
  const values = { email: normalizeEmail(body.email) };
  const password = asText(body.password);
  return { values, password, errors: formErrors(loginSchema, { ...values, password }) };
}

module.exports = { validateRegistration, validateLogin };
