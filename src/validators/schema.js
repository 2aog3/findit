const { z } = require('zod');

// a field can be missing or an array (sent twice); only a string counts
const asText = (value) => (typeof value === 'string' ? value : '');

// First problem of each field, in field order, each message once (Zod reports every failed check).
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

// id from an address: digits, no leading zero, 9 at most (fits INT UNSIGNED)
const idSchema = z.string().regex(/^[1-9]\d{0,8}$/).transform(Number);

// page number; anything else is page 1
const pageSchema = z.string().trim().regex(/^[1-9]\d{0,5}$/).transform(Number).catch(1);

// free text from the address: trimmed and cut to `max`; missing or repeated becomes ''
const searchText = (max) => z.preprocess((value) => asText(value).trim(), z.string()).transform((value) => value.slice(0, max));

// one of a fixed list; anything else becomes `fallback`, so a wrong filter is ignored
const choice = (list, fallback = '') => z.preprocess((value) => asText(value).trim(), z.enum(list)).catch(fallback);

const idParams = z.object({ id: idSchema });

module.exports = {
  idParams,
  z, asText, formErrors, idSchema, pageSchema, searchText, choice,
};
