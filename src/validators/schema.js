const { z } = require('zod');

// a field can be missing or an array (sent twice), so only strings count
const asText = (value) => (typeof value === 'string' ? value : '');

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

// 9 digits at most, so it fits INT UNSIGNED
const idSchema = z.string().regex(/^[1-9]\d{0,8}$/).transform(Number);

const pageSchema = z.string().trim().regex(/^[1-9]\d{0,5}$/).transform(Number).catch(1);

const searchText = (max) => z.preprocess((value) => asText(value).trim(), z.string()).transform((value) => value.slice(0, max));

// an unknown value falls back, so a bad filter is just ignored
const choice = (list, fallback = '') => z.preprocess((value) => asText(value).trim(), z.enum(list)).catch(fallback);

const idParams = z.object({ id: idSchema });

module.exports = {
  idParams,
  z, asText, formErrors, idSchema, pageSchema, searchText, choice,
};
