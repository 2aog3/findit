const { z, asText, formErrors } = require('./schema');

const NAME_MAX = 50;
// Control characters are the only thing refused: names come in many scripts, with hyphens,
// apostrophes and spaces.
const NO_CONTROL_CHARACTERS = /^[^\u0000-\u001f\u007f]*$/;

// Trims the ends and turns any run of spaces, tabs or line breaks into one space.
function cleanName(value) {
  return asText(value).replace(/\s+/g, ' ').trim();
}

const nameField = (lower, label) => z.string()
  .min(1, `Enter your ${lower}.`)
  .max(NAME_MAX, `${label} must be ${NAME_MAX} characters or fewer.`)
  .regex(NO_CONTROL_CHARACTERS, `${label} contains characters that are not allowed.`);

const nameShape = {
  first_name: nameField('first name', 'First name'),
  last_name: nameField('last name', 'Last name'),
};
const nameSchema = z.object(nameShape);

function validateName(body = {}) {
  const values = { first_name: cleanName(body.first_name), last_name: cleanName(body.last_name) };
  return { values, errors: formErrors(nameSchema, values) };
}

module.exports = { validateName, cleanName, nameShape, NAME_MAX };
