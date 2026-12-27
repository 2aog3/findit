const NAME_MAX = 50;

// A form field can arrive missing, or as an array if it is sent twice.
function text(value) {
  return typeof value === 'string' ? value : '';
}

// Trims the ends and turns any run of spaces, tabs or line breaks into one space.
function cleanName(value) {
  return text(value).replace(/\s+/g, ' ').trim();
}

// Both names are required, up to 50 characters each. Names are not limited to letters:
// students write them in many scripts, with hyphens, apostrophes and spaces ("Abu Zaid").
// Control characters are the only thing refused.
function validateName(body = {}) {
  const values = { first_name: cleanName(body.first_name), last_name: cleanName(body.last_name) };
  const errors = [];

  [['first_name', 'first name', 'First name'], ['last_name', 'last name', 'Last name']].forEach(([key, lower, label]) => {
    const value = values[key];
    if (!value) errors.push(`Enter your ${lower}.`);
    else if (value.length > NAME_MAX) errors.push(`${label} must be ${NAME_MAX} characters or fewer.`);
    // eslint-disable-next-line no-control-regex
    else if (/[\u0000-\u001f\u007f]/.test(value)) errors.push(`${label} contains characters that are not allowed.`);
  });

  return { values, errors };
}

module.exports = { validateName, cleanName, NAME_MAX };
