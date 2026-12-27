const request = require('supertest');

// A second copy of the whole app, started as if NODE_ENV were "production".
let app;
let pool;
let sessionStore;

beforeAll(() => {
  jest.isolateModules(() => {
    jest.doMock('../../src/config/env', () => ({
      ...jest.requireActual('../../src/config/env'),
      isProduction: true,
      secureCookies: true,
      trustProxy: 1,
    }));
    app = require('../../src/app');
    pool = require('../../src/config/db');
    ({ sessionStore } = require('../../src/config/session'));
  });
});

afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('production mode', () => {
  test('trusts the one proxy in front of the app', () => {
    expect(app.get('trust proxy')).toBe(1);
  });

  test('the session cookie is Secure and HttpOnly when the proxy says the request was HTTPS', async () => {
    const res = await request(app).get('/login').set('X-Forwarded-Proto', 'https');
    const cookie = res.headers['set-cookie'].find((value) => value.startsWith('findit.sid='));

    expect(cookie).toMatch(/;\s*Secure/i);
    expect(cookie).toMatch(/;\s*HttpOnly/i);
    expect(cookie).toMatch(/;\s*SameSite=Lax/i);
  });

  test('no session cookie is sent over plain http, so it can never travel unencrypted', async () => {
    const res = await request(app).get('/login');

    expect((res.headers['set-cookie'] || []).some((value) => value.startsWith('findit.sid='))).toBe(false);
  });

  test('sends HSTS and the upgrade-insecure-requests directive', async () => {
    const res = await request(app).get('/login').set('X-Forwarded-Proto', 'https');

    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['content-security-policy']).toContain('upgrade-insecure-requests');
  });
});

describe('error pages never show internals', () => {
  const { errorHandler } = require('../../src/middleware/errors');

  test.each([
    ['a database error', Object.assign(new Error("ER_ACCESS_DENIED: Access denied for user 'findit_app'@'localhost'"), { code: 'ER_ACCESS_DENIED_ERROR' })],
    ['a plain error with a stack', new Error('secret internal detail')],
  ])('%s gives a generic 500 page', (_, error) => {
    const rendered = [];
    const res = { headersSent: false, status() { return this; }, render: (view, data) => rendered.push(data) };
    jest.spyOn(console, 'error').mockImplementation(() => {});

    errorHandler(error, {}, res, () => {});

    expect(JSON.stringify(rendered)).not.toMatch(/secret internal|ER_ACCESS|findit_app|\bat .*\.js/);
    expect(rendered[0].status).toBe(500);
    expect(rendered[0].message).toBe('Something went wrong on our side.');
    console.error.mockRestore();
  });
});
