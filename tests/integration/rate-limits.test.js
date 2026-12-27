const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { LIMITS, settings, resetAllLimits } = require('../../src/config/rate-limit');

const PASSWORD = 'password123';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

async function createUser(name) {
  const email = `${name}@limits.test`;
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)',
    [name, 'Tester', email, await bcrypt.hash(PASSWORD, 4)],
  );
  return { id: result.insertId, email };
}

async function signIn(user) {
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email: user.email, password: PASSWORD });
  return agent;
}

// Sends `count` requests; returns the status of each.
async function send(count, makeRequest) {
  const statuses = [];
  for (let i = 0; i < count; i += 1) statuses.push((await makeRequest()).status);
  return statuses;
}

let alice;
let bob;

beforeAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@limits.test'");
  alice = await createUser('alice');
  bob = await createUser('bob');
  settings.enabled = true;
});

beforeEach(resetAllLimits);

afterAll(async () => {
  settings.enabled = false;
  await pool.execute("DELETE FROM users WHERE email LIKE '%@limits.test'");
  await sessionStore.close();
  await pool.end();
});

// Each request is stopped by the CSRF check (403) while it is under the limit, which keeps
// these tests from creating data. The one over the limit is stopped before that, with a 429.
describe.each([
  ['register', 'register', () => request(app).post('/register').type('form').send({})],
  ['report', 'report', null, (agent) => agent.post('/items/1/report').type('form').send({})],
  ['claim', 'claim', null, (agent) => agent.post('/items/1/claims').type('form').send({})],
  ['upload (new item)', 'upload', null, (agent) => agent.post('/items').type('form').send({})],
  ['profile', 'profile', null, (agent) => agent.post('/profile').type('form').send({})],
  ['photo', 'photo', null, (agent) => agent.get('/items/1/photo')],
])('%s limit', (label, name, anonymous, asMember) => {
  test('refuses the request after the limit, with a message that is not about login', async () => {
    const agent = asMember ? await signIn(alice) : null;
    const call = () => (agent ? asMember(agent) : anonymous());
    const { limit } = LIMITS[name];

    const statuses = await send(limit + 1, call);

    expect(statuses.slice(0, limit).every((status) => status !== 429)).toBe(true);
    expect(statuses[limit]).toBe(429);
    const blocked = await call();
    expect(blocked.text).not.toContain('login attempts');
    expect(blocked.headers['retry-after']).toBeDefined();
  }, 30000); // the photo limit is 1500 requests
});

describe('who is counted', () => {
  test('one student using up a limit does not block another student on the same address', async () => {
    const first = await signIn(alice);
    const second = await signIn(bob);
    const { limit } = LIMITS.profile;

    await send(limit + 1, () => first.post('/profile').type('form').send({}));

    expect((await first.post('/profile').type('form').send({})).status).toBe(429);
    expect((await second.post('/profile').type('form').send({})).status).not.toBe(429);
  });

  test('a different limit is not affected: reports still work after profile is used up', async () => {
    const agent = await signIn(alice);
    await send(LIMITS.profile.limit + 1, () => agent.post('/profile').type('form').send({}));

    expect((await agent.post('/items/1/report').type('form').send({})).status).not.toBe(429);
  });
});

describe('the settings', () => {
  test('every limit is positive and the login one stays strict', () => {
    Object.values(LIMITS).forEach(({ windowMs, limit }) => {
      expect(windowMs).toBeGreaterThan(0);
      expect(limit).toBeGreaterThan(0);
    });
    expect(LIMITS.login.limit).toBeLessThanOrEqual(5);
  });
});
