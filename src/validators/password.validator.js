const { PASSWORD_MIN_LENGTH, PASSWORD_MAX_BYTES } = require('../config/security');
const { isCommonPassword } = require('../config/common-passwords');
const { z, asText, formErrors } = require('./schema');

// Rules for a new password (registration and change password). It is built per request because
// "not the same as the email" and "matches the confirmation" need those values.
function passwordSchema(email, confirmation) {
  const local = email.split('@')[0];
  return z.object({
    password: z.string()
      .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
      // bcrypt ignores everything after 72 bytes (bytes, not characters)
      .refine((value) => Buffer.byteLength(value) <= PASSWORD_MAX_BYTES, `Password is too long (${PASSWORD_MAX_BYTES} bytes at most).`)
      .refine((value) => !isCommonPassword(value), 'That password is too common. Choose one that is harder to guess.')
      .refine((value) => ![email, local].includes(value.toLowerCase()), 'The password cannot be your email address.'),
    confirm_password: z.string().refine((value) => value === confirmation, 'The passwords do not match.'),
  });
}

// body: { password, confirm_password }. Returns the messages (empty when fine).
function validateNewPassword(body = {}, email = '') {
  const password = asText(body.password);
  const confirmation = asText(body.confirm_password);
  return formErrors(passwordSchema(email.toLowerCase(), password), { password, confirm_password: confirmation });
}

module.exports = { validateNewPassword, passwordSchema };
