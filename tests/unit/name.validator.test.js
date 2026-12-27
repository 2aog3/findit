const { validateName, cleanName, NAME_MAX } = require('../../src/validators/name.validator');
const { suggestLastName } = require('../../src/public/js/last-name-hint');

describe('validateName', () => {
  it('accepts a first and a last name', () => {
    expect(validateName({ first_name: 'Sara', last_name: 'Ali' })).toEqual({
      values: { first_name: 'Sara', last_name: 'Ali' },
      errors: [],
    });
  });

  it('trims the ends and turns repeated spaces into one', () => {
    expect(validateName({ first_name: '  Mary   Ann ', last_name: '\tAbu \n Zaid ' }).values)
      .toEqual({ first_name: 'Mary Ann', last_name: 'Abu Zaid' });
  });

  it('accepts names in other scripts, with hyphens, apostrophes and digits', () => {
    ['أحمد', 'Müller', "O'Brien", 'Al-Saleh', 'José', '李', 'Student 1'].forEach((name) => {
      expect(validateName({ first_name: name, last_name: name }).errors).toEqual([]);
    });
  });

  it('requires both names, and says which one is missing', () => {
    expect(validateName({ first_name: '', last_name: 'Ali' }).errors).toEqual(['Enter your first name.']);
    expect(validateName({ first_name: 'Sara', last_name: '   ' }).errors).toEqual(['Enter your last name.']);
    expect(validateName({}).errors).toEqual(['Enter your first name.', 'Enter your last name.']);
    expect(validateName(undefined).errors).toHaveLength(2);
  });

  it('allows 50 characters and refuses 51', () => {
    expect(validateName({ first_name: 'a'.repeat(NAME_MAX), last_name: 'b'.repeat(NAME_MAX) }).errors).toEqual([]);
    expect(validateName({ first_name: 'a'.repeat(NAME_MAX + 1), last_name: 'b' }).errors).toHaveLength(1);
    expect(validateName({ first_name: 'a', last_name: 'b'.repeat(NAME_MAX + 1) }).errors).toHaveLength(1);
  });

  it('counts the length after cleaning, not before', () => {
    expect(validateName({ first_name: `${'a'.repeat(NAME_MAX)}      `, last_name: 'b' }).errors).toEqual([]);
  });

  it('refuses control characters', () => {
    expect(validateName({ first_name: 'Sa\u0000ra', last_name: 'Ali' }).errors).toHaveLength(1);
    expect(validateName({ first_name: 'Sara', last_name: 'Al\u0007i' }).errors).toHaveLength(1);
  });

  it('ignores a name sent twice (an array) and other types', () => {
    expect(validateName({ first_name: ['a', 'b'], last_name: 'Ali' }).errors).toEqual(['Enter your first name.']);
    expect(validateName({ first_name: 5, last_name: {} }).errors).toHaveLength(2);
  });

  it('keeps markup as text: it is escaped when shown, not removed', () => {
    expect(validateName({ first_name: '<b>x</b>', last_name: 'Ali' }).errors).toEqual([]);
  });
});

describe('cleanName', () => {
  it('returns an empty string for anything that is not text', () => {
    expect(cleanName(undefined)).toBe('');
    expect(cleanName(['a'])).toBe('');
  });
});

describe('suggestLastName', () => {
  it.each([
    ['a.abuzaid4@gju.edu.jo', 'Abuzaid'],
    ['Sara.Haddad@gju.edu.jo', 'Haddad'],
    ['SARA.HADDAD@GJU.EDU.JO', 'Haddad'],
    ['  sara.ali@gju.edu.jo ', 'Ali'],
    ['m.al-saleh12@gju.edu.jo', 'Al-Saleh'],
    ["l.o'brien@gju.edu.jo", "O'Brien"],
    ['first.middle.last2@gju.edu.jo', 'Last'],
    ['s.1234@gju.edu.jo', ''],
  ])('suggests the last name of %s as "%s"', (email, expected) => {
    expect(suggestLastName(email)).toBe(expected);
  });

  it.each([
    'ahmad20051962@gju.edu.jo',
    'sara@gju.edu.jo',
    'a.b@gju.edu.jo',
    'sara.@gju.edu.jo',
    '.@gju.edu.jo',
    'sara._@gju.edu.jo',
    'sara.<script>@gju.edu.jo',
    '@gju.edu.jo',
    '',
    null,
    undefined,
  ])('gives no suggestion for %p', (email) => {
    expect(suggestLastName(email)).toBe('');
  });

  it('works on the part before the @ only', () => {
    expect(suggestLastName('sara@some.domain.com')).toBe('');
  });
});
