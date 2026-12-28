const { validateRegistration, validateLogin } = require('../../src/validators/auth.validator');

const valid = {
  first_name: 'Sara', last_name: 'Ali', email: 'sara@gju.edu.jo', password: 'long-enough-pass1', confirm_password: 'long-enough-pass1',
};

describe('validateRegistration', () => {
  test('accepts a valid form', () => {
    expect(validateRegistration(valid).errors).toEqual([]);
  });

  test('trims the name and lowercases the email', () => {
    const { values } = validateRegistration({ ...valid, first_name: '  Sara ', last_name: ' Al   Ali ', email: ' Sara@GJU.edu.JO ' });

    expect(values).toEqual({ first_name: 'Sara', last_name: 'Al Ali', email: 'sara@gju.edu.jo' });
  });

  test.each([
    ['empty first name', { first_name: '   ' }],
    ['empty last name', { last_name: '' }],
    ['long first name', { first_name: 'a'.repeat(51) }],
    ['long last name', { last_name: 'a'.repeat(51) }],
    ['bad email', { email: 'sara' }],
    ['long email', { email: `${'a'.repeat(150)}@gju.edu.jo` }],
    ['short password', { password: 'short', confirm_password: 'short' }],
    ['mismatched passwords', { confirm_password: 'long-enough-pass2' }],
    ['a field sent twice', { first_name: ['a', 'b'] }],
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

  test.each(['a?bcc=x%40evil.com&y=@gju.edu.jo', 'a&b@gju.edu.jo', 'a,b@gju.edu.jo', 'a;b@gju.edu.jo'])(
    'rejects %s: such characters would change a mailto: link',
    (email) => { expect(validateRegistration({ ...valid, email }).errors).toContain('Enter a valid email address.'); },
  );

  test('accepts letters, digits and . _ + - before the @', () => {
    expect(validateRegistration({ ...valid, email: 'a.b_c+d-4@gju.edu.jo' }).errors).toEqual([]);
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
    expect(validateLogin({ password: 'long-enough-pass1' }).errors).toHaveLength(1);
  });
});

describe('password policy', () => {
  const errorsFor = (password, email = 'sara@gju.edu.jo') => validateRegistration({
    ...valid, email, password, confirm_password: password,
  }).errors;

  test('needs 10 characters', () => {
    expect(errorsFor('abc12345X')[0]).toContain('at least 10');
    expect(errorsFor('abc12345XY')).toEqual([]);
  });

  test.each(['password123', 'Password123!', 'welcome2026', 'Qwertyuiop', 'iloveyou12', '1234567890', 'p@ssw0rd!!!!', 'University2026!'])(
    'refuses the common password %s',
    (password) => expect(errorsFor(password)).toEqual(['That password is too common. Choose one that is harder to guess.']),
  );

  test('refuses the email, or its first part', () => {
    expect(errorsFor('sara.haddad@gju.edu.jo', 'sara.haddad@gju.edu.jo')[0]).toContain('cannot be your email');
    expect(errorsFor('Sara.Haddad', 'sara.haddad@gju.edu.jo')[0]).toContain('cannot be your email');
  });

  test('accepts a long phrase', () => {
    expect(errorsFor('correct horse battery staple')).toEqual([]);
  });
});
