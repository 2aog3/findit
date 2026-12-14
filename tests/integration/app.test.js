const request = require('supertest');
const app = require('../../src/app');

describe('app', () => {
  test('home page returns 200', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('FindIt');
  });

  test('unknown URL returns 404', async () => {
    const res = await request(app).get('/no-such-page');

    expect(res.status).toBe(404);
    expect(res.text).toContain('could not find that page');
  });
});
