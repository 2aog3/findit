const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');

const PASSWORD = 'password123';
const EMAIL = 'pat.profile@gju.edu.jo';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

let agent;
let userId;

const phoneInDb = async () => (await pool.execute('SELECT phone FROM users WHERE id = ?', [userId]))[0][0].phone;
const save = (fields) => agent.post('/profile').type('form').send({ _csrf: agent.token, ...fields });

beforeAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%.profile@gju.edu.jo'");
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
    ['Pat Profile', EMAIL, await bcrypt.hash(PASSWORD, 4)],
  );
  userId = result.insertId;
  agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email: EMAIL, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/profile'));
});

afterAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%.profile@gju.edu.jo'");
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
});

describe('profile page', () => {
  it('sends a visitor who is not logged in to the login page', async () => {
    const res = await request(app).get('/profile');
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login/);
    const post = await request(app).post('/profile').type('form').send({ phone: '0791234567' });
    expect([302, 403]).toContain(post.status);
  });

  it('shows the name, the email and a country list that starts with Jordan', async () => {
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('Pat Profile');
    expect(page).toContain(EMAIL);
    expect(page).toContain('Jordan (+962)');
    expect(page.indexOf('Jordan (+962)')).toBeLessThan(page.indexOf('United Kingdom (+44)'));
    expect(page).toMatch(/<option value="JO" selected>/);
  });

  it('is linked from the navbar', async () => {
    expect((await agent.get('/items')).text).toContain('href="/profile"');
  });

  it('refuses a save without a CSRF token', async () => {
    const res = await agent.post('/profile').type('form').send({ phone_country: 'JO', phone: '0791234567' });
    expect(res.status).toBe(403);
    expect(await phoneInDb()).toBeNull();
  });

  it('saves a valid number in E.164 and shows it again', async () => {
    const res = await save({ phone_country: 'JO', phone: '079 123 4567' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/profile');
    expect(await phoneInDb()).toBe('+962791234567');
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('saved');
    expect(page).toContain('value="07 9123 4567"');
  });

  it('uses the chosen country, and shows that country when the form is opened again', async () => {
    await save({ phone_country: 'GB', phone: '020 7183 8750' });
    expect(await phoneInDb()).toBe('+442071838750');
    expect((await agent.get('/profile')).text).toMatch(/<option value="GB" selected>/);
  });

  it('refuses an invalid number, keeps the old one and keeps what was typed', async () => {
    await save({ phone_country: 'JO', phone: '0791234567' });
    const res = await save({ phone_country: 'JO', phone: '12345' });
    expect(res.headers.location).toBe('/profile');
    expect(await phoneInDb()).toBe('+962791234567');
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('valid phone number');
    expect(page).toContain('value="12345"');
  });

  it('refuses a number typed with a country code, and an unknown country', async () => {
    await save({ phone_country: 'JO', phone: '+962791234567' });
    await save({ phone_country: 'ZZ', phone: '0791234567' });
    expect(await phoneInDb()).toBe('+962791234567');
  });

  it('removes the number when the field is emptied', async () => {
    await save({ phone_country: 'JO', phone: '0791234567' });
    await save({ phone_country: 'JO', phone: '' });
    expect(await phoneInDb()).toBeNull();
    expect((await agent.get('/profile')).text).toContain('removed');
  });

  it('escapes a script typed into the phone field', async () => {
    await save({ phone_country: 'JO', phone: '<script>alert(1)</script>' });
    const page = (await agent.get('/profile')).text;
    expect(page).not.toContain('<script>alert(1)</script>');
    expect(await phoneInDb()).toBeNull();
  });
});
