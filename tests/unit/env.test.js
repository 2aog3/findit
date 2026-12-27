const { checkSettings, adminPasswordProblem } = require('../../src/config/env');

const GOOD_SECRET = 'f3a9c1d27b8e4056a1b2c3d4e5f60718293a4b5c6d7e8f90';
const settings = (overrides = {}) => ({
  sessionSecret: GOOD_SECRET,
  db: { user: 'findit_app', password: 'a-long-database-password' },
  ...overrides,
});

describe('checkSettings', () => {
  test('accepts a long random secret', () => {
    expect(checkSettings(settings(), { production: false })).toEqual([]);
    expect(checkSettings(settings(), { production: true })).toEqual([]);
  });

  test.each([
    ['empty', ''],
    ['short', 'abc123'],
    ['31 characters', 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d'],
    ['one repeated character', 'a'.repeat(40)],
    ['two repeated characters', 'ab'.repeat(30)],
    ['a placeholder', 'change-me-to-a-long-random-string-please'],
    ['a placeholder (case)', 'Your-Secret-Goes-Here-1234567890abcdef'],
  ])('refuses a secret that is %s, in every environment', (_, secret) => {
    const problems = checkSettings(settings({ sessionSecret: secret }), { production: false });

    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('SESSION_SECRET');
    expect(problems[0]).toContain('randomBytes');
  });

  test('refuses root and an empty database password in production only', () => {
    const risky = settings({ db: { user: 'root', password: '' } });

    expect(checkSettings(risky, { production: false })).toEqual([]);
    expect(checkSettings(risky, { production: true })).toHaveLength(2);
  });

  test('reports every problem at once', () => {
    const problems = checkSettings(settings({ sessionSecret: 'x', db: { user: 'root', password: '' } }), { production: true });

    expect(problems).toHaveLength(3);
  });

  test('never prints the secret itself', () => {
    expect(checkSettings(settings({ sessionSecret: 'hunter2-hunter2' }), { production: false }).join()).not.toContain('hunter2');
  });
});

describe('adminPasswordProblem', () => {
  test.each([undefined, '', 'short', '11 chars abc'.slice(0, 11)])('refuses %p', (password) => {
    expect(adminPasswordProblem(password)).toContain('at least 12');
  });

  test('accepts 12 characters', () => {
    expect(adminPasswordProblem('twelve chars')).toBeNull();
  });
});
