const { validateRegistration, validateLogin } = require('../../src/validators/auth.validator');

const valid = {
  name: 'Sara', email: 'sara@gju.edu.jo', password: 'password123', confirm_password: 'password123',
};

describe('validateRegistration', () => {
  test('accepts a valid form', () => {
    expect(validateRegistration(valid).errors).toEqual([]);
  });

  test('trims the name and lowercases the email', () => {
    const { values } = validateRegistration({ ...valid, name: '  Sara ', email: ' Sara@GJU.edu.JO ' });

    expect(values).toEqual({ name: 'Sara', email: 'sara@gju.edu.jo' });
  });

  test.each([
    ['empty name', { name: '   ' }],
    ['long name', { name: 'a'.repeat(101) }],
    ['bad email', { email: 'sara' }],
    ['long email', { email: `${'a'.repeat(150)}@gju.edu.jo` }],
    ['short password', { password: 'short', confirm_password: 'short' }],
    ['mismatched passwords', { confirm_password: 'password124' }],
    ['a field sent twice', { name: ['a', 'b'] }],
  ])('rejects %s', (_, change) => {
    expect(validateRegistration({ ...valid, ...change }).errors).toHaveLength(1);
  });

  test.each([
    'sara@gmail.com',
    'sara@gju.edu.jo.example.com',
    'sara@notgju.edu.jo',
    'sara@student.gju.edu.jo',
    'sara@gju.edu',
    'sara@@gju.edu.jo',
    'a@b@gju.edu.jo',
  ])('rejects the email %s: only @gju.edu.jo is accepted', (email) => {
    const { errors } = validateRegistration({ ...valid, email });

    expect(errors).toHaveLength(1);
  });

  test('names the required domain in the message', () => {
    expect(validateRegistration({ ...valid, email: 'sara@gmail.com' }).errors[0]).toContain('@gju.edu.jo');
  });

  test('limits the password by bytes, not characters', () => {
    const password = 'é'.repeat(37); // 37 characters, 74 bytes

    expect(validateRegistration({ ...valid, password, confirm_password: password }).errors)
      .toHaveLength(1);
  });

  test('copes with a missing body', () => {
    expect(validateRegistration(undefined).errors.length).toBeGreaterThan(0);
  });
});

describe('validateLogin', () => {
  test('requires both fields', () => {
    expect(validateLogin({ email: 'sara@gju.edu.jo' }).errors).toHaveLength(1);
    expect(validateLogin({ password: 'password123' }).errors).toHaveLength(1);
  });
});
