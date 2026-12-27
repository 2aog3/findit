const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { loginAttempts } = require('../../src/config/rate-limit');

const PASSWORD = 'long-enough-pass1';

// Loads a form and returns the CSRF token inside it.
async function tokenFrom(agent, url) {
  const res = await agent.get(url);
  return res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];
}

async function register(agent, overrides = {}) {
  const _csrf = await tokenFrom(agent, '/register');
  return agent.post('/register').type('form').send({
    _csrf,
    first_name: 'Sara',
    last_name: 'Auth',
    email: 'sara.auth@gju.edu.jo',
    password: PASSWORD,
    confirm_password: PASSWORD,
    ...overrides,
  });
}

async function login(agent, email = 'sara.auth@gju.edu.jo', password = PASSWORD) {
  const _csrf = await tokenFrom(agent, '/login');
  return agent.post('/login').type('form').send({ _csrf, email, password });
}

async function findUser(email) {
  const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
  return rows[0];
}

const sessionId = (res) => res.headers['set-cookie']?.[0].split(';')[0];

beforeEach(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%.auth@gju.edu.jo'");
  await loginAttempts.resetAll();
});

afterAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%.auth@gju.edu.jo'");
  await pool.execute('DELETE FROM sessions');
  await sessionStore.close();
  await pool.end();
});

describe('registration', () => {
  test('creates a student with a hashed password', async () => {
    const agent = request.agent(app);

    const res = await register(agent);

    expect(res.headers.location).toBe('/login');
    const user = await findUser('sara.auth@gju.edu.jo');
    expect(user.role).toBe('student');
    expect(user.password_hash).not.toContain(PASSWORD);
    expect((await agent.get('/login')).text).toContain('Account created');
  });

  test('ignores a role sent by the client', async () => {
    await register(request.agent(app), { role: 'admin' });

    expect((await findUser('sara.auth@gju.edu.jo')).role).toBe('student');
  });

  test.each([
    'sara.auth@gmail.com',
    'sara.auth@student.gju.edu.jo',
    'sara.auth@gju.edu.jo.example.com',
  ])('refuses %s, which is not a @gju.edu.jo address', async (email) => {
    const agent = request.agent(app);

    const res = await register(agent, { email });

    expect(res.headers.location).toBe('/register');
    expect(await findUser(email)).toBeUndefined();
    const page = (await agent.get('/register')).text;
    expect(page).toContain('@gju.edu.jo');
    expect(page).toContain(`value="${email}"`);
  });

  test('needs both a first name and a last name, and says which is missing', async () => {
    for (const [change, message] of [
      [{ first_name: '' }, 'Enter your first name.'],
      [{ last_name: '  ' }, 'Enter your last name.'],
    ]) {
      const agent = request.agent(app);
      const res = await register(agent, change);
      expect(res.headers.location).toBe('/register');
      expect((await agent.get('/register')).text).toContain(message);
      expect(await findUser('sara.auth@gju.edu.jo')).toBeUndefined();
    }
  });

  test('stores the two names, cleaned, and shows the full name', async () => {
    const agent = request.agent(app);
    await register(agent, { first_name: '  Sara  ', last_name: ' Abu   Zaid ' });
    const user = await findUser('sara.auth@gju.edu.jo');
    expect(user.first_name).toBe('Sara');
    expect(user.last_name).toBe('Abu Zaid');
    await login(agent);
    expect((await agent.get('/items')).text).toContain('Sara Abu Zaid');
  });

  test('never blocks a last name that differs from the one in the email', async () => {
    // The email would suggest "Auth", but the student's name is their own business.
    const res = await register(request.agent(app), { email: 'a.auth@gju.edu.jo', last_name: 'Completely Different' });
    expect(res.headers.location).toBe('/login');
    expect((await findUser('a.auth@gju.edu.jo')).last_name).toBe('Completely Different');
  });

  test('the register page has two name fields, and loads the hint script', async () => {
    const page = (await request(app).get('/register')).text;
    expect(page).toContain('name="first_name"');
    expect(page).toContain('name="last_name"');
    expect(page).not.toContain('name="name"');
    expect(page).toContain('/js/last-name-hint.js');
    // The hint is only text added by the script; nothing is filled in by the server.
    expect(page).toMatch(/id="last_name"[^>]*value=""/);
  });

  test('serves the hint script', async () => {
    const res = await request(app).get('/js/last-name-hint.js');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/javascript/);
  });

  test('accepts the university address in capitals', async () => {
    const res = await register(request.agent(app), { email: 'Sara.Auth@GJU.EDU.JO' });

    expect(res.headers.location).toBe('/login');
    expect(await findUser('sara.auth@gju.edu.jo')).toBeDefined();
  });

  test('an older account with another address can still log in', async () => {
    // The admin and the demo students were created before the rule. Same table, same login.
    const bcrypt = require('bcrypt');
    await pool.execute(
      'INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)',
      ['Old', 'Account', 'old.auth@gju.edu.jo', await bcrypt.hash(PASSWORD, 4)],
    );
    await pool.execute("UPDATE users SET email = 'legacy@findit.local' WHERE email = 'old.auth@gju.edu.jo'");
    try {
      const res = await login(request.agent(app), 'legacy@findit.local');
      expect(res.headers.location).toBe('/');
    } finally {
      await pool.execute("DELETE FROM users WHERE email = 'legacy@findit.local'");
    }
  });

  test('rejects a duplicate email and keeps the typed values, not the password', async () => {
    await register(request.agent(app));
    const agent = request.agent(app);

    const res = await register(agent, { first_name: 'Other Sara', email: 'SARA.AUTH@gju.edu.jo' });

    expect(res.headers.location).toBe('/register');
    const page = (await agent.get('/register')).text;
    expect(page).toContain('already registered');
    expect(page).toContain('value="Other Sara"');
    expect(page).not.toContain(PASSWORD);
  });

  test('two requests at once create one account', async () => {
    const agents = [request.agent(app), request.agent(app)];

    const results = await Promise.all(agents.map((agent) => register(agent)));

    expect(results.map((res) => res.headers.location).sort()).toEqual(['/login', '/register']);
  });

  test('escapes HTML in the echoed name', async () => {
    const agent = request.agent(app);

    await register(agent, { first_name: '"><script>x</script>', email: 'bad' });

    expect((await agent.get('/register')).text).not.toContain('<script>x');
  });
});

describe('login and logout', () => {
  beforeEach(() => register(request.agent(app)));

  test('logs in with a new session ID and a safe cookie', async () => {
    const agent = request.agent(app);
    const form = await agent.get('/login');
    const _csrf = form.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

    const res = await agent.post('/login').type('form')
      .send({ _csrf, email: 'sara.auth@gju.edu.jo', password: PASSWORD });

    expect(res.headers.location).toBe('/');
    expect(sessionId(res)).not.toBe(sessionId(form));
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
    expect(res.headers['set-cookie'][0]).toMatch(/SameSite=Lax/);
    expect((await agent.get('/')).text).toContain('Welcome, Sara Auth.');
  });

  test('gives the same message for a wrong password and an unknown email', async () => {
    const attempts = [['sara.auth@gju.edu.jo', 'wrong-password'], ['nobody.auth@gju.edu.jo', PASSWORD]];

    for (const [email, password] of attempts) {
      const agent = request.agent(app);
      await login(agent, email, password);

      expect((await agent.get('/login')).text).toContain('Email or password is incorrect.');
    }
  });

  test('refuses a disabled account', async () => {
    await pool.execute("UPDATE users SET is_active = FALSE WHERE email = 'sara.auth@gju.edu.jo'");
    const agent = request.agent(app);

    const res = await login(agent);

    expect(res.headers.location).toBe('/login');
    expect((await agent.get('/login')).text).toContain('disabled');
  });

  test('logs out a user who is disabled while logged in', async () => {
    const agent = request.agent(app);
    await login(agent);

    await pool.execute("UPDATE users SET is_active = FALSE WHERE email = 'sara.auth@gju.edu.jo'");

    expect((await agent.get('/')).text).not.toContain('Log out');
  });

  test('logout destroys the session, and the old cookie stops working', async () => {
    const agent = request.agent(app);
    const cookie = sessionId(await login(agent));
    const _csrf = await tokenFrom(agent, '/');

    const res = await agent.post('/logout').type('form').send({ _csrf });

    expect(res.headers.location).toBe('/login');
    expect((await request(app).get('/').set('Cookie', cookie)).text).not.toContain('Log out');
  });

  test('a session survives a server restart', async () => {
    const cookie = sessionId(await login(request.agent(app)));

    // A second copy of the app with empty memory, like after a nodemon restart.
    let restarted;
    jest.isolateModules(() => {
      restarted = {
        app: require('../../src/app'),
        pool: require('../../src/config/db'),
        store: require('../../src/config/session').sessionStore,
      };
    });

    try {
      const res = await request(restarted.app).get('/').set('Cookie', cookie);

      expect(res.text).toContain('Log out');
    } finally {
      await restarted.store.close();
      await restarted.pool.end();
    }
  });
});

describe('CSRF', () => {
  test.each(['/register', '/login', '/logout'])('%s without a token is refused', async (url) => {
    const res = await request(app).post(url).type('form').send({ email: 'sara.auth@gju.edu.jo' });

    expect(res.status).toBe(403);
  });

  test('a wrong token is refused and creates nothing', async () => {
    const agent = request.agent(app);

    const res = await register(agent, { _csrf: 'a'.repeat(64) });

    expect(res.status).toBe(403);
    expect(await findUser('sara.auth@gju.edu.jo')).toBeUndefined();
  });
});

describe('login rate limit', () => {
  beforeEach(() => register(request.agent(app)));

  test('blocks after 5 failures, even with the right password', async () => {
    for (let i = 0; i < 5; i += 1) {
      expect((await login(request.agent(app), 'sara.auth@gju.edu.jo', 'wrong-password')).status).toBe(302);
    }
    const agent = request.agent(app);

    const res = await login(agent);

    expect(res.status).toBe(429);
    expect(res.text).toContain('Too many failed login attempts');
  });

  test('successful logins are not counted', async () => {
    for (let i = 0; i < 7; i += 1) {
      expect((await login(request.agent(app))).headers.location).toBe('/');
    }
  });
});
