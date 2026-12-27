const { z, formErrors, idSchema, pageSchema, searchText, choice } = require('../../src/validators/schema');
const { validate } = require('../../src/middleware/validate');
const { validateItem, parseSearch } = require('../../src/validators/item.validator');
const { validateRegistration } = require('../../src/validators/auth.validator');
const { validateClaim } = require('../../src/validators/claim.validator');
const { validateReport } = require('../../src/validators/report.validator');
const { validatePhone } = require('../../src/validators/phone.validator');

describe('formErrors', () => {
  const schema = z.object({
    a: z.string().min(3, 'a is short').regex(/^x/, 'a must start with x'),
    b: z.string().min(1, 'b is empty'),
  });

  test('is empty for valid input', () => {
    expect(formErrors(schema, { a: 'xyz', b: 'ok' })).toEqual([]);
  });

  test('gives one message per field, in field order', () => {
    // "a" breaks two checks but only the first is shown.
    expect(formErrors(schema, { a: 'a', b: '' })).toEqual(['a is short', 'b is empty']);
  });

  test('does not repeat a message', () => {
    const twice = z.object({ a: z.string().min(1, 'fill it in'), b: z.string().min(1, 'fill it in') });
    expect(formErrors(twice, { a: '', b: '' })).toEqual(['fill it in']);
  });
});

describe('schema helpers', () => {
  test.each([['7', 7], ['123456789', 123456789]])('idSchema accepts %s', (input, id) => {
    expect(idSchema.parse(input)).toBe(id);
  });

  test.each(['0', '012', '1234567890', '-1', '1.5', ' 7', 'x', '', ['7'], undefined, null, 7])('idSchema refuses %p', (input) => {
    expect(idSchema.safeParse(input).success).toBe(false);
  });

  test('pageSchema falls back to page 1', () => {
    expect(pageSchema.parse('3')).toBe(3);
    ['0', '-2', 'abc', '9999999', ['2'], undefined].forEach((bad) => expect(pageSchema.parse(bad)).toBe(1));
  });

  test('searchText trims, cuts and ignores anything that is not text', () => {
    expect(searchText(5).parse('  abcdefgh ')).toBe('abcde');
    expect(searchText(5).parse(['a', 'b'])).toBe('');
    expect(searchText(5).parse({ $ne: 1 })).toBe('');
  });

  test('choice keeps only listed values', () => {
    const color = choice(['red', 'blue'], 'red');
    expect(color.parse(' blue ')).toBe('blue');
    expect(color.parse('green')).toBe('red');
    expect(color.parse(['blue'])).toBe('red');
    expect(color.parse('__proto__')).toBe('red');
  });
});

describe('validate middleware', () => {
  const run = (options, req) => {
    const next = jest.fn();
    validate(options)(req, {}, next);
    return next;
  };

  test('puts clean params and query on req.valid', () => {
    const req = { params: { id: '12' }, query: { page: '2' } };
    const next = run({ params: z.object({ id: idSchema }), query: z.object({ page: pageSchema }) }, req);

    expect(next).toHaveBeenCalledWith();
    expect(req.valid).toEqual({ params: { id: 12 }, query: { page: 2 } });
  });

  test('answers 404 for a bad id', () => {
    const next = run({ params: z.object({ id: idSchema }) }, { params: { id: 'abc' }, query: {} });

    expect(next.mock.calls[0][0]).toMatchObject({ status: 404 });
  });
});

describe('malformed form input never throws', () => {
  const odd = [undefined, null, 5, true, ['a', 'b'], [], {}, { $gt: '' }, 'x'.repeat(100000)];

  test.each(odd)('every validator copes with %p in every field', (value) => {
    const body = Object.fromEntries([
      'first_name', 'last_name', 'email', 'password', 'confirm_password', 'title', 'category', 'color', 'campus',
      'building', 'spot', 'room', 'event_date', 'description', 'proof', 'reason', 'phone', 'phone_country',
    ].map((name) => [name, value]));

    expect(validateRegistration(body).errors.length).toBeGreaterThan(0);
    expect(validateItem(body).errors.length).toBeGreaterThan(0);
    expect(validateClaim(body).errors.length).toBeGreaterThan(0);
    expect(validateReport(body).errors.length).toBeGreaterThan(0);
    expect(() => validatePhone(body)).not.toThrow();
    expect(() => parseSearch(body)).not.toThrow();
  });
});
