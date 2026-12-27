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

  it('shows the form straight away while no number is saved', async () => {
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('Pat Profile');
    expect(page).toContain(EMAIL);
    expect(page).toContain('name="phone"');
    expect(page).not.toContain('>Change<');
    expect(page).toContain('Jordan (+962)');
    expect(page.indexOf('Jordan (+962)')).toBeLessThan(page.indexOf('United Kingdom (+44)'));
    expect(page).toMatch(/<option value="JO" selected>/);
    expect(page).toContain('/js/phone-field.js');
  });

  it('is linked from the navbar', async () => {
    expect((await agent.get('/items')).text).toContain('href="/profile"');
  });

  it('serves the phone library for the browser, and only that file', async () => {
    const res = await agent.get('/vendor/libphonenumber-max.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
    expect((await agent.get('/vendor/libphonenumber-max.js.map')).status).toBe(404);
    expect((await agent.get('/vendor/../package.json')).status).toBe(404);
    expect((await agent.get('/js/phone-field.js')).status).toBe(200);
  });

  it('refuses a save without a CSRF token', async () => {
    const res = await agent.post('/profile').type('form').send({ phone_country: 'JO', phone: '0772659854' });
    expect(res.status).toBe(403);
    expect(await phoneInDb()).toBeNull();
  });

  it.each([
    ['with the leading 0', '0772659854'],
    ['without the leading 0', '772659854'],
    ['with spaces', '07 7265 9854'],
    ['with dashes', '077-2659-854'],
    ['as +962', '+962 7 7265 9854'],
    ['as 00962', '00962772659854'],
  ])('saves a Jordan number typed %s as E.164', async (_, typed) => {
    await save({ phone_country: 'JO', phone: '' });
    const res = await save({ phone_country: 'JO', phone: typed });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/profile');
    expect(await phoneInDb()).toBe('+962772659854');
  });

  it('saves a number for the chosen country', async () => {
    await save({ phone_country: 'GB', phone: '020 7183 8750' });
    expect(await phoneInDb()).toBe('+442071838750');
    await save({ phone_country: 'IT', phone: '06 1234 5678' });
    expect(await phoneInDb()).toBe('+390612345678');
  });

  it('shows a saved number read-only, in international format, with Change and Remove', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('saved');
    expect(page).toContain('+962 7 7265 9854');
    expect(page).toContain('href="/profile?edit=1"');
    expect(page).toContain('action="/profile/phone/remove"');
    expect(page).toContain('Remove');
    // The form is hidden until Change is chosen.
    expect(page).not.toContain('name="phone"');
    expect(page).not.toContain('name="phone_country"');
  });

  it('opens the form, filled in, after Change; and the right country is chosen', async () => {
    await save({ phone_country: 'GB', phone: '020 7183 8750' });
    const page = (await agent.get('/profile?edit=1')).text;
    expect(page).toContain('name="phone"');
    expect(page).toContain('value="020 7183 8750"');
    expect(page).toMatch(/<option value="GB" selected>/);
    expect(page).toContain('href="/profile">Cancel');
  });

  it('refuses an invalid number, keeps the old one, and shows the form with what was typed', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    const res = await save({ phone_country: 'JO', phone: '12345' });
    expect(res.headers.location).toBe('/profile');
    expect(await phoneInDb()).toBe('+962772659854');
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('valid phone number');
    expect(page).toContain('value="12345"');
    expect(page).toContain('name="phone"');
  });

  it.each(['abc', '+962', '00', '0191234567', '0772659854123456'])('refuses %s', async (typed) => {
    await save({ phone_country: 'JO', phone: '' });
    await save({ phone_country: 'JO', phone: typed });
    expect(await phoneInDb()).toBeNull();
  });

  it('refuses an unknown country', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    await save({ phone_country: 'ZZ', phone: '0791234567' });
    expect(await phoneInDb()).toBe('+962772659854');
  });

  it('removes the number with the Remove button', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    const res = await agent.post('/profile/phone/remove').type('form').send({ _csrf: agent.token });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/profile');
    expect(await phoneInDb()).toBeNull();
    const page = (await agent.get('/profile')).text;
    expect(page).toContain('removed');
    expect(page).toContain('name="phone"');
  });

  it('refuses Remove without a CSRF token, or from a visitor who is not logged in', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    expect((await agent.post('/profile/phone/remove').type('form').send({})).status).toBe(403);
    expect(await phoneInDb()).toBe('+962772659854');
    const visitor = await request(app).post('/profile/phone/remove').type('form').send({});
    expect([302, 403]).toContain(visitor.status);
    expect(await phoneInDb()).toBe('+962772659854');
  });

  it('still removes the number when the field is emptied and saved', async () => {
    await save({ phone_country: 'JO', phone: '0772659854' });
    await save({ phone_country: 'JO', phone: '' });
    expect(await phoneInDb()).toBeNull();
  });

  it('escapes a script typed into the phone field', async () => {
    await save({ phone_country: 'JO', phone: '' });
    await save({ phone_country: 'JO', phone: '<script>alert(1)</script>' });
    const page = (await agent.get('/profile')).text;
    expect(page).not.toContain('<script>alert(1)</script>');
    expect(await phoneInDb()).toBeNull();
  });
});
