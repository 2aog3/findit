const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const adminRouter = require('../../src/routes/admin.routes');

const PASSWORD = 'password123';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

// Every route the admin router has, read from the router itself, so a route added later is
// tested without anyone remembering to add it here.
function adminRoutes() {
  return adminRouter.stack
    .filter((layer) => layer.route)
    .flatMap((layer) => Object.keys(layer.route.methods).map((method) => ({
      method,
      path: `/admin${layer.route.path === '/' ? '' : layer.route.path}`.replace(':id', '1'),
    })));
}

let student;
let admin;

async function createUser(name, role) {
  const email = `${name}@access.test`;
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [name, 'Tester', email, await bcrypt.hash(PASSWORD, 4), role],
  );
  return { id: result.insertId, email };
}

async function signIn(user) {
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email: user.email, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/items/new'));
  return agent;
}

beforeAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@access.test'");
  student = await createUser('stu', 'student');
  admin = await createUser('adm', 'admin');
});

afterAll(async () => {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@access.test'");
  await sessionStore.close();
  await pool.end();
});

describe('the admin area is admin-only', () => {
  const routes = adminRoutes();

  test('the router has the routes we expect (so the list above is not empty)', () => {
    expect(routes.length).toBeGreaterThanOrEqual(12);
    expect(routes.filter((route) => route.method === 'post').length).toBeGreaterThanOrEqual(8);
  });

  test.each(routes.map((route) => [route.method.toUpperCase(), route.path, route]))(
    '%s %s: a visitor is sent to log in, a student gets 403, an admin gets in',
    async (_, __, route) => {
      const visitor = await request(app)[route.method](route.path).type('form').send({});
      expect(visitor.status).toBe(302);
      expect(visitor.headers.location).toBe('/login');

      const studentAgent = await signIn(student);
      const asStudent = await studentAgent[route.method](route.path).type('form').send({ _csrf: studentAgent.token });
      expect(asStudent.status).toBe(403);

      const adminAgent = await signIn(admin);
      const asAdmin = await adminAgent[route.method](route.path).type('form').send({ _csrf: adminAgent.token });
      expect([200, 302, 404]).toContain(asAdmin.status);
    },
  );
});

describe('member pages need a login', () => {
  test.each([
    ['get', '/items'], ['get', '/items/new'], ['get', '/items/mine'], ['get', '/items/1'], ['get', '/items/1/edit'],
    ['get', '/notifications'], ['get', '/profile'],
    ['post', '/items'], ['post', '/items/1'], ['post', '/items/1/delete'], ['post', '/items/1/return'],
    ['post', '/items/1/claims'], ['post', '/items/1/report'], ['post', '/claims/1/approve'], ['post', '/claims/1/reject'],
    ['post', '/notifications/read-all'], ['post', '/notifications/1/open'], ['post', '/profile'], ['post', '/profile/name'],
    ['post', '/profile/phone/remove'],
  ])('%s %s sends a visitor to log in', async (method, path) => {
    const res = await request(app)[method](path).type('form').send({});

    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/login');
  });

  test.each(['/items/1/photo', '/claims/1/photo'])('%s is a 404 for a visitor, not a hint that it exists', async (path) => {
    expect((await request(app).get(path)).status).toBe(404);
  });
});
