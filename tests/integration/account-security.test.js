const bcrypt = require('bcrypt');
const request = require('supertest');
const OTPAuth = require('otpauth');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { loginAttempts, resetAllLimits, settings: limitSettings } = require('../../src/config/rate-limit');
const { settings } = require('../../src/config/security');

const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'another-long-passphrase';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];
const LOGIN_FAILED = 'Email or password is incorrect.';

let counter = 0;
let clockOffset = 0;
const realNow = Date.now.bind(Date);

async function createUser(role = 'student') {
  counter += 1;
  const email = `user${counter}@sec.test`;
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    ['Sec', `User${counter}`, email, await bcrypt.hash(PASSWORD, 4), role],
  );
  return { id: result.insertId, email };
}

async function loginAs(agent, email, password = PASSWORD) {
  const _csrf = tokenIn(await agent.get('/login'));
  await loginAttempts.resetAll();
  return agent.post('/login').type('form').send({ _csrf, email, password });
}

async function signedIn(user) {
  const agent = request.agent(app);
  await loginAs(agent, user.email);
  return agent;
}

const post = async (agent, path, body, page = '/profile') => agent.post(path).type('form').send({ _csrf: tokenIn(await agent.get(page)), ...body });
const eventsOf = async (userId) => (await pool.execute('SELECT event, detail FROM security_events WHERE user_id = ? ORDER BY id', [userId]))[0].map((row) => row.event);

// A 6-digit code for a base32 secret, `steps` periods from the real time. The server's clock is
// moved by the same amount, so every call can use a code that has not been used before.
function codeFor(secret, steps = 0) {
  clockOffset += steps * 30000;
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate({ timestamp: realNow() + clockOffset });
}

const codesIn = (res) => [...res.text.matchAll(/<code>([a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{2})<\/code>/g)].map((match) => match[1]);

async function setUpTwoFactor(user) {
  const agent = await signedIn(user);
  await post(agent, '/profile/2fa/start', { current_password: PASSWORD }, '/profile/2fa');
  const page = await agent.get('/profile/2fa');
  const secret = page.text.match(/<code>([A-Z2-7]{16,})<\/code>/)[1];
  const res = await post(agent, '/profile/2fa/enable', { code: codeFor(secret) }, '/profile/2fa');
  // the codes are in the answer to the form itself: they are never stored, so no later page has them
  const recovery = codesIn(res);
  return { agent, secret, recovery, res };
}

beforeAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@sec.test'");
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffset);
  limitSettings.enabled = false;
});

beforeEach(async () => {
  clockOffset = 0;
  settings.checkBreachedPasswords = false;
  settings.requireAdminTwoFactor = false;
  await loginAttempts.resetAll();
  await resetAllLimits();
});

afterAll(async () => {
  jest.restoreAllMocks();
  await pool.execute("DELETE FROM users WHERE email LIKE '%@sec.test'");
  await sessionStore.close();
  await pool.end();
});

describe('account lockout', () => {
  test('five wrong passwords lock the account, and then even the right one is refused', async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) {
      const res = await loginAs(request.agent(app), user.email, 'wrong-password-here');
      expect(res.headers.location).toBe('/login');
    }

    const agent = request.agent(app);
    const res = await loginAs(agent, user.email);
    expect(res.headers.location).toBe('/login');
    expect((await agent.get('/login')).text).toContain(LOGIN_FAILED);
    const [[row]] = await pool.execute('SELECT locked_until IS NOT NULL AS locked FROM users WHERE id = ?', [user.id]);
    expect(Boolean(row.locked)).toBe(true);
    expect(await eventsOf(user.id)).toEqual(expect.arrayContaining(['login_failed', 'account_locked', 'login_blocked']));
  });

  test('the lock ends after 15 minutes and the right password works again', async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) await loginAs(request.agent(app), user.email, 'wrong-password-here');

    clockOffset = 16 * 60 * 1000; // the clock in this process moves, but the lock is judged by the database
    await pool.execute('UPDATE users SET locked_until = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [user.id]);
    const res = await loginAs(request.agent(app), user.email);

    expect(res.headers.location).toBe('/');
    const [[row]] = await pool.execute('SELECT failed_logins FROM users WHERE id = ?', [user.id]);
    expect(row.failed_logins).toBe(0);
  });

  test('after a lock runs out, one more wrong password does not lock again at once', async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) await loginAs(request.agent(app), user.email, 'wrong-password-here');
    await pool.execute('UPDATE users SET locked_until = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [user.id]);

    await loginAs(request.agent(app), user.email, 'wrong-password-here');

    const [[row]] = await pool.execute('SELECT failed_logins, locked_until FROM users WHERE id = ?', [user.id]);
    expect(row.failed_logins).toBe(1);
    expect(row.locked_until).toBeNull();
  });

  test('a locked account, a wrong password and an unknown email all look the same', async () => {
    const user = await createUser();
    for (let i = 0; i < 5; i += 1) await loginAs(request.agent(app), user.email, 'wrong-password-here');
    const pages = [];
    for (const [email, password] of [[user.email, PASSWORD], [user.email, 'nope-nope-nope'], ['nobody@sec.test', PASSWORD]]) {
      const agent = request.agent(app);
      const res = await loginAs(agent, email, password);
      pages.push([res.status, res.headers.location, (await agent.get('/login')).text.includes(LOGIN_FAILED)]);
    }

    expect(new Set(pages.map((page) => JSON.stringify(page))).size).toBe(1);
  });

  test('a success clears the count', async () => {
    const user = await createUser();
    for (let i = 0; i < 4; i += 1) await loginAs(request.agent(app), user.email, 'wrong-password-here');
    await loginAs(request.agent(app), user.email);

    const [[row]] = await pool.execute('SELECT failed_logins FROM users WHERE id = ?', [user.id]);
    expect(row.failed_logins).toBe(0);
  });
});

describe('breached passwords', () => {
  const registration = (password) => ({
    first_name: 'Sara', last_name: 'Haddad', email: `reg${(counter += 1)}@gju.edu.jo`, password, confirm_password: password,
  });
  const register = async (body) => {
    const agent = request.agent(app);
    const _csrf = tokenIn(await agent.get('/register'));
    const res = await agent.post('/register').type('form').send({ _csrf, ...body });
    return { res, page: (await agent.get('/register')).text, agent };
  };
  afterEach(() => pool.execute("DELETE FROM users WHERE email LIKE 'reg%@gju.edu.jo'"));

  test('sends only the first 5 characters of the hash, and refuses a password in the list', async () => {
    settings.checkBreachedPasswords = true;
    const password = 'a-passphrase-from-a-breach';
    const sha1 = require('crypto').createHash('sha1').update(password).digest('hex').toUpperCase();
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, text: async () => `0000000000000000000000000000000000A:3\r\n${sha1.slice(5)}:42\r\n`,
    });

    const { res, page } = await register(registration(password));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toBe(`https://api.pwnedpasswords.com/range/${sha1.slice(0, 5)}`);
    expect(JSON.stringify(fetchSpy.mock.calls)).not.toContain(sha1.slice(5));
    expect(JSON.stringify(fetchSpy.mock.calls)).not.toContain(password);
    expect(res.headers.location).toBe('/register');
    expect(page).toContain('known data breach');
    fetchSpy.mockRestore();
  });

  test('accepts a password that is not in the list', async () => {
    settings.checkBreachedPasswords = true;
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, text: async () => '0018A45C4D1DEF81644B54AB7F969B88D65:1\r\n' });

    const { res } = await register(registration('a-fresh-unique-passphrase'));

    expect(res.headers.location).toBe('/login');
    fetchSpy.mockRestore();
  });

  test.each([
    ['the request fails', () => Promise.reject(new Error('network down'))],
    ['the service answers with an error', () => Promise.resolve({ ok: false, status: 503 })],
  ])('fails open and logs when %s', async (_, answer) => {
    settings.checkBreachedPasswords = true;
    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(answer);
    const logSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

    const { res } = await register(registration('a-fresh-unique-passphrase'));

    expect(res.headers.location).toBe('/login');
    expect(logSpy.mock.calls.flat().join(' ')).toContain('Breached-password check skipped');
    fetchSpy.mockRestore();
    logSpy.mockRestore();
  });
});

describe('change password', () => {
  const change = (agent, body) => post(agent, '/profile/password', { current_password: PASSWORD, password: NEW_PASSWORD, confirm_password: NEW_PASSWORD, ...body });
  const flashOf = async (agent) => (await agent.get('/profile')).text;

  test('needs the current password', async () => {
    const agent = await signedIn(await createUser());
    await change(agent, { current_password: 'not-my-password' });

    expect(await flashOf(agent)).toContain('current password is not correct');
  });

  test.each([
    ['a short one', 'short', 'at least 10'],
    ['a common one', 'password123456', 'too common'],
    ['one that does not match', NEW_PASSWORD, 'do not match'],
  ])('refuses %s', async (_, password, message) => {
    const agent = await signedIn(await createUser());
    await change(agent, { password, confirm_password: password === NEW_PASSWORD ? 'something-else-here' : password });

    expect(await flashOf(agent)).toContain(message);
  });

  test('changes it, keeps this session, ends the others, and logs it', async () => {
    const user = await createUser();
    const here = await signedIn(user);
    const elsewhere = await signedIn(user);

    await change(here, {});

    expect((await here.get('/profile')).status).toBe(200);
    expect((await elsewhere.get('/profile')).headers.location).toBe('/login');
    expect((await loginAs(request.agent(app), user.email, PASSWORD)).headers.location).toBe('/login');
    expect((await loginAs(request.agent(app), user.email, NEW_PASSWORD)).headers.location).toBe('/');
    expect(await eventsOf(user.id)).toContain('password_changed');
  });

  test('the session id changes', async () => {
    const agent = request.agent(app);
    const loggedIn = await loginAs(agent, (await createUser()).email);
    const changed = await change(agent, {});
    const sid = (res) => res.headers['set-cookie'].find((cookie) => cookie.startsWith('findit.sid=')).split(';')[0];

    expect(sid(changed)).not.toBe(sid(loggedIn));
  });
});

describe('session timeouts', () => {
  test('the cookie lasts 30 minutes from the last request', async () => {
    const res = await loginAs(request.agent(app), (await createUser()).email);
    const expires = new Date(res.headers['set-cookie'].find((cookie) => cookie.startsWith('findit.sid')).match(/Expires=([^;]+)/)[1]).getTime();

    expect(Math.round((expires - realNow()) / 60000)).toBeGreaterThanOrEqual(29);
    expect(Math.round((expires - realNow()) / 60000)).toBeLessThanOrEqual(30);
  });

  test('a session ends 8 hours after login, however busy it is', async () => {
    const agent = await signedIn(await createUser());
    // a request every 20 minutes keeps the idle timer fresh
    for (let minutes = 20; minutes <= 7 * 60; minutes += 20) {
      clockOffset = minutes * 60 * 1000;
      expect((await agent.get('/profile')).status).toBe(200);
    }

    clockOffset = 8 * 3600 * 1000 + 60000;
    expect((await agent.get('/profile')).headers.location).toBe('/login');
  });
});

describe('recovery codes', () => {
  const codesLeft = async (userId) => (await pool.execute('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', [userId]))[0][0].n;
  const newCodes = (agent, fields) => post(agent, '/profile/2fa/codes', fields, '/profile/2fa');

  test('the codes are shown once, not cached, and never written to the session in plain text', async () => {
    const user = await createUser();
    const { res, recovery, agent } = await setUpTwoFactor(user);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain(`data-email="${user.email}"`);
    expect(res.text).toContain('Download as .txt');
    expect(res.text).toContain('Copy all');
    const [sessions] = await pool.query('SELECT data FROM sessions');
    for (const code of recovery) expect(sessions.some((row) => row.data.includes(code))).toBe(false);
    expect(codesIn(await agent.get('/profile/2fa'))).toEqual([]);
  });

  test.each([['app code'], ['recovery code']])('new codes after an %s: the old ones stop working, and it is logged', async (proof) => {
    const user = await createUser();
    const { agent, secret, recovery } = await setUpTwoFactor(user);
    clockOffset = 60 * 1000; // the setup code cannot be used twice

    const res = await newCodes(agent, { code: proof === 'app code' ? codeFor(secret) : recovery[9] });
    const fresh = codesIn(res);
    expect(res.status).toBe(200);
    expect(fresh).toHaveLength(10);
    expect(fresh).not.toContain(recovery[0]);
    expect(await codesLeft(user.id)).toBe(10);
    expect(await eventsOf(user.id)).toContain('recovery_codes_regenerated');

    for (const [code, goesTo] of [[recovery[0], '/login/2fa'], [fresh[0], '/']]) {
      const other = request.agent(app);
      await loginAs(other, user.email);
      expect((await post(other, '/login/2fa', { code }, '/login/2fa')).headers.location).toBe(goesTo);
    }
  });

  test.each([[{}], [{ current_password: PASSWORD }], [{ code: '000000' }]])('refuses %j and keeps the old codes', async (fields) => {
    const user = await createUser();
    const { agent, recovery } = await setUpTwoFactor(user);
    const res = await newCodes(agent, fields);

    expect(res.status).toBe(302);
    expect(await eventsOf(user.id)).not.toContain('recovery_codes_regenerated');
    const other = request.agent(app);
    await loginAs(other, user.email);
    expect((await post(other, '/login/2fa', { code: recovery[0] }, '/login/2fa')).headers.location).toBe('/');
  });

  test('needs a CSRF token', async () => {
    const { agent } = await setUpTwoFactor(await createUser());
    expect((await agent.post('/profile/2fa/codes').type('form').send({ code: '000000' })).status).toBe(403);
  });

  test('warns when 3 or fewer codes are left', async () => {
    const user = await createUser();
    const { agent } = await setUpTwoFactor(user);
    const use = (count) => pool.query('UPDATE recovery_codes SET used_at = NOW() WHERE user_id = ? AND used_at IS NULL LIMIT ?', [user.id, count]);

    await use(6); // 4 left
    expect((await agent.get('/profile/2fa')).text).not.toContain('running out of recovery codes');
    expect((await agent.get('/profile')).text).not.toContain('recovery codes are left');

    await use(1); // 3 left
    expect((await agent.get('/profile/2fa')).text).toContain('running out of recovery codes');
    expect((await agent.get('/profile')).text).toContain('Only 3 recovery codes are left');
  });
});

describe('two-factor login', () => {
  test.each([[{}], [{ current_password: 'not-the-password' }]])('setup does not start without the password: %j', async (fields) => {
    const agent = await signedIn(await createUser());
    await post(agent, '/profile/2fa/start', fields, '/profile/2fa');
    const page = (await agent.get('/profile/2fa')).text;

    expect(page).toContain('That password is not correct.');
    expect(page).not.toMatch(/<code>[A-Z2-7]{16,}<\/code>/);
    // and there is no secret to confirm
    await post(agent, '/profile/2fa/enable', { code: '000000' }, '/profile/2fa');
    expect((await agent.get('/profile/2fa')).text).not.toContain('not correct');
  });

  test('an admin without it cannot fetch photos, and the refusal is an ordinary error page', async () => {
    settings.requireAdminTwoFactor = true;
    const agent = await signedIn(await createUser('admin'));
    for (const path of ['/items/1/photo', '/claims/1/photo']) {
      const res = await agent.get(path);
      expect(res.status).toBe(403);
      expect(res.text).toContain('Not allowed');
    }
    // the navbar's log out form on that page needs a token even here
    const student = await signedIn(await createUser());
    const missing = await student.get('/items/999999/photo');
    expect([missing.status, missing.text.includes('Page not found'), missing.text.includes('ReferenceError')]).toEqual([404, true, false]);
  });
  test('setup shows recovery codes once, and turns two-factor on', async () => {
    const user = await createUser();
    const { recovery, agent } = await setUpTwoFactor(user);

    expect(recovery).toHaveLength(10);
    expect((await agent.get('/profile/2fa')).text).not.toContain(recovery[0]);
    const [rows] = await pool.execute('SELECT code_hash FROM recovery_codes WHERE user_id = ?', [user.id]);
    expect(rows).toHaveLength(10);
    rows.forEach((row) => expect(recovery).not.toContain(row.code_hash));
    const [[stored]] = await pool.execute('SELECT totp_secret, totp_enabled FROM users WHERE id = ?', [user.id]);
    expect(Boolean(stored.totp_enabled)).toBe(true);
    expect(stored.totp_secret).not.toMatch(/^[A-Z2-7]{16,}$/);
    expect(await eventsOf(user.id)).toContain('two_factor_enabled');
  });

  test('a wrong code at setup does not turn it on', async () => {
    const agent = await signedIn(await createUser());
    await post(agent, '/profile/2fa/start', { current_password: PASSWORD }, '/profile/2fa');
    await post(agent, '/profile/2fa/enable', { code: '000000' }, '/profile/2fa');

    expect((await agent.get('/profile/2fa')).text).toContain('not correct');
  });

  test('login asks for the code, and only the right one logs in', async () => {
    const user = await createUser();
    const { secret } = await setUpTwoFactor(user);
    const agent = request.agent(app);
    const first = await loginAs(agent, user.email);

    expect(first.headers.location).toBe('/login/2fa');
    expect((await agent.get('/profile')).headers.location).toBe('/login');

    await post(agent, '/login/2fa', { code: '123456' }, '/login/2fa');
    expect((await agent.get('/profile')).headers.location).toBe('/login');
    const ok = await post(agent, '/login/2fa', { code: codeFor(secret, 1) }, '/login/2fa');
    expect(ok.headers.location).toBe('/');
    expect((await agent.get('/profile')).status).toBe(200);
    expect(await eventsOf(user.id)).toEqual(expect.arrayContaining(['two_factor_failed', 'login']));
  });

  test('a code works once: replaying it fails', async () => {
    const user = await createUser();
    const { secret } = await setUpTwoFactor(user);
    const code = codeFor(secret, 1);

    for (const expected of ['/', '/login/2fa']) {
      const agent = request.agent(app);
      await loginAs(agent, user.email);
      expect((await post(agent, '/login/2fa', { code }, '/login/2fa')).headers.location).toBe(expected);
    }
  });

  test('a recovery code logs in once, then never again', async () => {
    const user = await createUser();
    const { recovery } = await setUpTwoFactor(user);

    for (const expected of ['/', '/login/2fa']) {
      const agent = request.agent(app);
      await loginAs(agent, user.email);
      expect((await post(agent, '/login/2fa', { code: recovery[0] }, '/login/2fa')).headers.location).toBe(expected);
    }
    expect(await eventsOf(user.id)).toContain('recovery_code_used');
  });

  test('wrong codes lock the account like wrong passwords', async () => {
    const user = await createUser();
    await setUpTwoFactor(user);
    const agent = request.agent(app);
    await loginAs(agent, user.email);
    for (let i = 0; i < 5; i += 1) await post(agent, '/login/2fa', { code: '111111' }, '/login/2fa');

    const [[row]] = await pool.execute('SELECT locked_until IS NOT NULL AS locked FROM users WHERE id = ?', [user.id]);
    expect(Boolean(row.locked)).toBe(true);
  });

  test('code attempts are rate limited', async () => {
    limitSettings.enabled = true;
    const user = await createUser();
    const { secret } = await setUpTwoFactor(user);
    await resetAllLimits();
    const agent = request.agent(app);
    await loginAs(agent, user.email);
    const token = tokenIn(await agent.get('/login/2fa'));
    const statuses = [];
    for (let i = 0; i < 12; i += 1) {
      statuses.push((await agent.post('/login/2fa').type('form').send({ _csrf: token, code: '222222' })).status);
      await pool.execute('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?', [user.id]);
    }
    limitSettings.enabled = false;

    expect(statuses).toContain(429);
    expect(secret).toBeDefined();
  });

  test('turning it off needs the password and a code', async () => {
    const user = await createUser();
    const { agent, secret } = await setUpTwoFactor(user);

    await post(agent, '/profile/2fa/disable', { current_password: 'wrong', code: codeFor(secret, 1) }, '/profile/2fa');
    expect((await pool.execute('SELECT totp_enabled FROM users WHERE id = ?', [user.id]))[0][0].totp_enabled).toBe(1);
    await post(agent, '/profile/2fa/disable', { current_password: PASSWORD, code: '000000' }, '/profile/2fa');
    expect((await pool.execute('SELECT totp_enabled FROM users WHERE id = ?', [user.id]))[0][0].totp_enabled).toBe(1);

    await post(agent, '/profile/2fa/disable', { current_password: PASSWORD, code: codeFor(secret, 1) }, '/profile/2fa');
    expect((await pool.execute('SELECT totp_enabled FROM users WHERE id = ?', [user.id]))[0][0].totp_enabled).toBe(0);
    expect((await pool.execute('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?', [user.id]))[0][0].n).toBe(0);
    expect(await eventsOf(user.id)).toContain('two_factor_disabled');
  });

  test('an admin cannot turn it off', async () => {
    const admin = await createUser('admin');
    const { agent, secret } = await setUpTwoFactor(admin);

    await post(agent, '/profile/2fa/disable', { current_password: PASSWORD, code: codeFor(secret, 1) }, '/profile/2fa');

    expect((await pool.execute('SELECT totp_enabled FROM users WHERE id = ?', [admin.id]))[0][0].totp_enabled).toBe(1);
  });

  test('an admin without it is sent to the setup page, and nothing else opens', async () => {
    settings.requireAdminTwoFactor = true;
    const admin = await createUser('admin');
    const agent = await signedIn(admin);

    for (const path of ['/admin', '/items', '/profile', '/notifications']) {
      const res = await agent.get(path);
      expect([res.status, res.headers.location]).toEqual([302, '/profile/2fa']);
    }
    expect((await agent.get('/profile/2fa')).status).toBe(200);
    expect((await request(app).get('/healthz')).status).toBe(200);

    settings.requireAdminTwoFactor = false;
  });

  test('a student is never forced', async () => {
    settings.requireAdminTwoFactor = true;
    const agent = await signedIn(await createUser());

    expect((await agent.get('/items')).status).toBe(200);
  });
});

describe('security log', () => {
  test('admins see it, students do not, and no secret is in it', async () => {
    const admin = await createUser('admin');
    const student = await createUser();
    await loginAs(request.agent(app), student.email, 'My-Typed-Secret-Password');
    const adminAgent = await signedIn(admin);

    const page = await adminAgent.get('/admin/security');
    expect(page.status).toBe(200);
    expect(page.text).toContain('Failed login');
    expect(page.text).not.toContain('My-Typed-Secret-Password');
    expect((await (await signedIn(student)).get('/admin/security')).status).toBe(403);
    expect((await request(app).get('/admin/security')).headers.location).toBe('/login');

    const [rows] = await pool.query('SELECT event, ip, detail FROM security_events');
    expect(JSON.stringify(rows)).not.toMatch(/My-Typed-Secret|correct-horse/);
  });

  test('admin changes to accounts are logged', async () => {
    const admin = await createUser('admin');
    const student = await createUser();
    const agent = await signedIn(admin);
    await post(agent, `/admin/users/${student.id}/disable`, { back: '/admin/users' }, '/admin/users');

    expect(await eventsOf(admin.id)).toContain('admin_disabled_user');
  });
});

describe('health check', () => {
  test('answers without a login or a session', async () => {
    const res = await request(app).get('/healthz');

    expect([res.status, res.text]).toEqual([200, 'ok']);
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});
