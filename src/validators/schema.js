const { z } = require('zod');

// A form field can be missing, or an array when it is sent twice. Only a string counts.
const asText = (value) => (typeof value === 'string' ? value : '');

// What a form shows: the first problem of each field, in field order, each message once.
// Zod reports every failed check, but a person fixes one thing per field at a time.
function formErrors(schema, values) {
  const result = schema.safeParse(values);
  if (result.success) return [];

  const seenFields = new Set();
  const messages = [];
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (seenFields.has(field)) continue;
    seenFields.add(field);
    if (!messages.includes(issue.message)) messages.push(issue.message);
  }
  return messages;
}

// An id from an address: digits only, no leading zero, at most 9 digits (fits INT UNSIGNED).
const idSchema = z.string().regex(/^[1-9]\d{0,8}$/).transform(Number);

// A page number. Anything else means page 1.
const pageSchema = z.string().trim().regex(/^[1-9]\d{0,5}$/).transform(Number).catch(1);

// Free text from the address bar: trimmed and cut to `max`. A missing or repeated value is ''.
const searchText = (max) => z.preprocess((value) => asText(value).trim(), z.string()).transform((value) => value.slice(0, max));

// One of a fixed list. Anything else becomes `fallback`, so a wrong filter is simply ignored.
const choice = (list, fallback = '') => z.preprocess((value) => asText(value).trim(), z.enum(list)).catch(fallback);

// The route parameter schemas, used by validate({ params }).
const idParams = z.object({ id: idSchema });

module.exports = {
  idParams,
  z, asText, formErrors, idSchema, pageSchema, searchText, choice,
};
