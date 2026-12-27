const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');

afterAll(async () => {
  await sessionStore.close();
  await pool.end();
});

describe('security headers', () => {
  // A page, a static file, a redirect and an error: all four must carry them.
  test.each([['/', 200], ['/css/style.css', 200], ['/items', 302], ['/no-such-page', 404]])('%s (%i)', async (path, status) => {
    const res = await request(app).get(path);

    expect(res.status).toBe(status);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['permissions-policy']).toContain('camera=()');
    expect(res.headers['cross-origin-embedder-policy']).toBe('require-corp');
  });

  test('the policy allows only our own origin and no inline code', () => request(app).get('/').then((res) => {
    const policy = res.headers['content-security-policy'];

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("style-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  }));

  test('HSTS is not sent outside production (it would be ignored over http)', async () => {
    expect((await request(app).get('/')).headers['strict-transport-security']).toBeUndefined();
  });
});

describe('no page needs inline code (what the policy would block)', () => {
  const pages = ['/', '/login', '/register'];

  test.each(pages)('%s has no inline script, style attribute or on* handler', async (path) => {
    const { text } = await request(app).get(path);

    expect(text).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(text).not.toMatch(/\sstyle\s*=/i);
    expect(text).not.toMatch(/\son[a-z]+\s*=/i);
  });
});

describe('production headers', () => {
  const headersIn = (production) => {
    let policy;
    let hsts;
    jest.isolateModules(() => {
      jest.doMock('../../src/config/env', () => ({ secureCookies: production }));
      const middleware = require('../../src/middleware/security-headers');
      const headers = {};
      const res = { setHeader: (name, value) => { headers[name.toLowerCase()] = value; }, removeHeader: () => {} };
      middleware({ headers: {}, method: 'GET' }, res, () => {});
      policy = headers['content-security-policy'];
      hsts = headers['strict-transport-security'];
    });
    return { policy, hsts };
  };

  test('sends HSTS and upgrades insecure requests', () => {
    const { policy, hsts } = headersIn(true);

    expect(hsts).toMatch(/max-age=15552000/);
    expect(policy).toContain('upgrade-insecure-requests');
  });

  test('sends neither in development', () => {
    const { policy, hsts } = headersIn(false);

    expect(hsts).toBeUndefined();
    expect(policy).not.toContain('upgrade-insecure-requests');
  });
});
