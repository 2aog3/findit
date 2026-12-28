const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const reportModel = require('../../src/models/report.model');
const { sessionStore } = require('../../src/config/session');

const PASSWORD = 'password123';
const REASON = 'The photo was copied from another website.';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

let owner;
let reporter;
let other;
let admin;

async function signIn(first, last, role = 'student') {
  const email = `${first}.${last}@reports.test`.toLowerCase();
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [first, last, email, await bcrypt.hash(PASSWORD, 4), role],
  );
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/items/new'));
  agent.id = result.insertId;
  return agent;
}

async function addItem(userId, fields = {}) {
  const [result] = await pool.execute(
    `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, event_date, description, status, is_hidden)
     VALUES (?, 'found', ?, 'Keys', 'Black', 'Main Campus', 'Building D', 'Classroom', '2026-11-01', 'Found it.', ?, ?)`,
    [userId, fields.title || 'Reported wallet', fields.status || 'open', fields.is_hidden || 0],
  );
  return result.insertId;
}

const post = (agent, url, fields = {}) => agent.post(url).type('form').send({ _csrf: agent.token, ...fields });
const report = (agent, itemId, reason = REASON) => post(agent, `/items/${itemId}/report`, { reason });
const reportsOn = async (itemId) => (await pool.execute('SELECT * FROM reports WHERE item_id = ? ORDER BY id', [itemId]))[0];

async function cleanUp() {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@reports.test'");
}

beforeAll(async () => {
  await cleanUp();
  owner = await signIn('Olga', 'Owner');
  reporter = await signIn('Rami', 'Reporter');
  other = await signIn('Omar', 'Other');
  admin = await signIn('Ada', 'Admin', 'admin');
});

afterAll(async () => {
  await cleanUp();
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
});

describe('reporting an item as suspicious', () => {
  it('stores a pending report with the reason, trimmed', async () => {
    const itemId = await addItem(owner.id);
    const res = await report(reporter, itemId, `  ${REASON}  `);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/items/${itemId}`);

    const rows = await reportsOn(itemId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      item_id: itemId, reporter_id: reporter.id, reason: REASON, status: 'pending',
    });
    expect((await reporter.get(`/items/${itemId}`)).text).toContain('An admin will review this item');
  });

  it('does not change the item: nothing is hidden or removed by a report', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    const [[item]] = await pool.execute('SELECT status, is_hidden FROM items WHERE id = ?', [itemId]);
    expect(item).toEqual({ status: 'open', is_hidden: 0 });
    expect((await other.get(`/items/${itemId}`)).status).toBe(200);
  });

  it('lets several students report the same item, once each', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    await report(other, itemId);
    await report(admin, itemId);
    expect(await reportsOn(itemId)).toHaveLength(3);
  });

  it('keeps the first report when the same student reports the item again', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    const again = await report(reporter, itemId, 'A completely different reason here.');
    expect(again.status).toBe(302);
    const rows = await reportsOn(itemId);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBe(REASON);
  });

  it('says so when you try to report twice', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    await report(reporter, itemId);
    // The message is flashed to the next page view, which is the item page.
    expect((await reporter.get(`/items/${itemId}`)).text).toContain('You have already reported this item.');
  });

  it('refuses a report on your own item, in the controller and in the database', async () => {
    const itemId = await addItem(owner.id);
    const res = await report(owner, itemId);
    expect(res.status).toBe(302);
    expect(await reportsOn(itemId)).toEqual([]);
    expect((await owner.get(`/items/${itemId}`)).text).toContain('You cannot report your own item.');

    // Even without the controller's check the SQL refuses it.
    expect(await reportModel.create(itemId, owner.id, REASON)).toBe(false);
    expect(await reportsOn(itemId)).toEqual([]);
  });

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['blank', '        '],
    ['too short', 'fake'],
    ['too long', 'x'.repeat(256)],
    ['an array', [REASON, REASON]],
  ])('refuses a reason that is %s', async (_, reason) => {
    const itemId = await addItem(owner.id);
    await post(reporter, `/items/${itemId}/report`, { reason });
    expect(await reportsOn(itemId)).toEqual([]);
  });

  it('accepts a reason of 10 and of 255 characters', async () => {
    const first = await addItem(owner.id);
    const second = await addItem(owner.id);
    await report(reporter, first, 'x'.repeat(10));
    await report(reporter, second, 'y'.repeat(255));
    expect(await reportsOn(first)).toHaveLength(1);
    expect((await reportsOn(second))[0].reason).toHaveLength(255);
  });

  it('keeps what was typed when the reason is refused', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId, 'too short');
    const page = (await reporter.get(`/items/${itemId}`)).text;
    expect(page).toContain('at least 10 characters');
    expect(page).toContain('too short');
  });

  it('keeps Arabic text as typed, and escapes markup when it is shown again', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId, 'الصورة منسوخة من موقع آخر');
    expect((await reportsOn(itemId))[0].reason).toBe('الصورة منسوخة من موقع آخر');

    await report(other, itemId, '<script>x</script>');
    // Too short to be stored, so it is shown again in the form: escaped.
    expect((await other.get(`/items/${itemId}`)).text).not.toContain('<script>x</script>');
  });

  it('answers 404 for a hidden item, an unknown item and a bad id, and stores nothing', async () => {
    const hidden = await addItem(owner.id, { is_hidden: 1 });
    expect((await report(reporter, hidden)).status).toBe(404);
    expect(await reportsOn(hidden)).toEqual([]);
    expect((await report(reporter, 999999999)).status).toBe(404);
    expect((await report(reporter, 'abc')).status).toBe(404);
  });

  it('lets an admin report a hidden item, which only admins and its owner can see', async () => {
    const hidden = await addItem(owner.id, { is_hidden: 1 });
    expect((await report(admin, hidden)).status).toBe(302);
    expect(await reportsOn(hidden)).toHaveLength(1);
  });

  it('needs a CSRF token', async () => {
    const itemId = await addItem(owner.id);
    const res = await reporter.post(`/items/${itemId}/report`).type('form').send({ reason: REASON });
    expect(res.status).toBe(403);
    expect(await reportsOn(itemId)).toEqual([]);
  });

  it('sends a visitor who is not logged in to the login page', async () => {
    const itemId = await addItem(owner.id);
    const res = await request(app).post(`/items/${itemId}/report`).type('form').send({ reason: REASON });
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login/);
    expect(await reportsOn(itemId)).toEqual([]);
  });
});

// an item with a claim by `claimant`, in the given item and claim status
async function addClaimed(claimant, itemStatus = 'claimed', claimStatus = 'approved') {
  const itemId = await addItem(owner.id, { status: itemStatus });
  await pool.execute(
    'INSERT INTO claims (item_id, claimant_id, proof, status) VALUES (?, ?, ?, ?)',
    [itemId, claimant.id, 'My initials are inside.', claimStatus],
  );
  return itemId;
}

const HANDOVER = 'The finder does not answer my messages.';

describe('reports by item status', () => {
  it('open: stores a suspicious report from a student', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    expect((await reportsOn(itemId))[0].kind).toBe('suspicious');
  });

  it('claimed: the approved claimant gets the handover link, and it is stored as a handover problem', async () => {
    const itemId = await addClaimed(reporter);
    const page = (await reporter.get(`/items/${itemId}`)).text;
    expect(page).toContain('Report a problem with the handover');
    expect(page).not.toContain('Report as suspicious');

    await report(reporter, itemId, HANDOVER);
    const rows = await reportsOn(itemId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'handover', reason: HANDOVER, status: 'pending' });
    expect((await reporter.get(`/items/${itemId}`)).text).toContain('You reported a problem with the handover.');
    expect((await owner.get(`/items/${itemId}`)).text).not.toContain(HANDOVER);
  });

  it('claimed: an admin who is the approved claimant gets the link too', async () => {
    const itemId = await addClaimed(admin);
    expect((await admin.get(`/items/${itemId}`)).text).toContain('Report a problem with the handover');
  });

  it.each([['another student', () => other], ['the finder', () => owner], ['an admin', () => admin]])(
    'claimed: %s gets no link and cannot report',
    async (_, who) => {
      const itemId = await addClaimed(reporter);
      expect((await who().get(`/items/${itemId}`)).text).not.toContain(`action="/items/${itemId}/report"`);
      await report(who(), itemId);
      expect(await reportsOn(itemId)).toEqual([]);
      expect(await reportModel.create(itemId, who().id, REASON, 'handover')).toBe(false);
      expect(await reportModel.create(itemId, who().id, REASON, 'suspicious')).toBe(false);
    },
  );

  it('claimed: a rejected claimant cannot report', async () => {
    const itemId = await addClaimed(other, 'claimed', 'rejected');
    expect((await other.get(`/items/${itemId}`)).text).not.toContain(`action="/items/${itemId}/report"`);
    await report(other, itemId);
    expect(await reportsOn(itemId)).toEqual([]);
  });

  it('returned: nobody gets a link and nothing is stored', async () => {
    const itemId = await addClaimed(reporter, 'returned');
    for (const agent of [reporter, other, admin, owner]) {
      expect((await agent.get(`/items/${itemId}`)).text).not.toContain(`action="/items/${itemId}/report"`);
    }
    await report(reporter, itemId);
    await report(other, itemId);
    expect(await reportsOn(itemId)).toEqual([]);
    expect(await reportModel.create(itemId, reporter.id, REASON, 'handover')).toBe(false);
    expect(await reportModel.create(itemId, other.id, REASON, 'suspicious')).toBe(false);
    expect((await other.get(`/items/${itemId}`)).text).toContain('can no longer be reported');
  });

  it('a report made while open does not block a handover problem later', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    await pool.execute("UPDATE items SET status = 'claimed' WHERE id = ?", [itemId]);
    await pool.execute(
      "INSERT INTO claims (item_id, claimant_id, proof, status) VALUES (?, ?, 'Mine.', 'approved')",
      [itemId, reporter.id],
    );
    await report(reporter, itemId, HANDOVER);
    expect((await reportsOn(itemId)).map((row) => row.kind)).toEqual(['suspicious', 'handover']);
  });
});

describe('the report form on the item page', () => {
  it('is offered to others but not to the owner', async () => {
    const itemId = await addItem(owner.id);
    const others = (await reporter.get(`/items/${itemId}`)).text;
    expect(others).toContain('Something wrong with this item?');
    expect(others).toContain('Report as suspicious');
    expect(others).toContain(`action="/items/${itemId}/report"`);
    const ownerPage = (await owner.get(`/items/${itemId}`)).text;
    expect(ownerPage).not.toContain('Something wrong with this item?');
    expect(ownerPage).not.toContain('Report as suspicious');
    expect(ownerPage).not.toContain('/report"');
  });

  it('is replaced by a message once you have reported', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId);
    const page = (await reporter.get(`/items/${itemId}`)).text;
    expect(page).toContain('You reported this item.');
    expect(page).not.toContain(`action="/items/${itemId}/report"`);
    // Another student still sees the form.
    expect((await other.get(`/items/${itemId}`)).text).toContain(`action="/items/${itemId}/report"`);
  });

  it('never shows the owner who reported, or why', async () => {
    const itemId = await addItem(owner.id);
    await report(reporter, itemId, 'A very private reason to report this.');
    const page = (await owner.get(`/items/${itemId}`)).text;
    expect(page).not.toContain('Rami');
    expect(page).not.toContain('A very private reason');
    expect(page).not.toContain('reported this item');
    expect((await other.get(`/items/${itemId}`)).text).not.toContain('A very private reason');
  });
});
