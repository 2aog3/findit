const fs = require('fs/promises');
const path = require('path');
const bcrypt = require('bcrypt');
const request = require('supertest');
const sharp = require('sharp');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { UPLOAD_DIR } = require('../../src/config/multer');
const { cleanPhoto, savePhoto } = require('../../src/services/photo.service');
const adminLog = require('../../src/models/admin-log.model');
const statsModel = require('../../src/models/stats.model');
const adminService = require('../../src/services/admin.service');

const PASSWORD = 'password123';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

let admin;
let otherAdmin;
let student;
let owner;
let reporter;

async function createUser(first, last, role = 'student') {
  const email = `${first}.${last}@admin.test`.toLowerCase();
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [first, last, email, await bcrypt.hash(PASSWORD, 4), role],
  );
  return { id: result.insertId, email };
}

async function signIn(user) {
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email: user.email, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/items/new'));
  agent.id = user.id;
  return agent;
}

async function addItem(userId, fields = {}) {
  const [result] = await pool.execute(
    `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, event_date, description,
       status, is_hidden, photo_path, returned_at)
     VALUES (?, ?, ?, 'Keys', 'Black', 'Main Campus', 'Building D', 'Classroom', '2026-11-01', 'Found it.', ?, ?, ?, ?)`,
    [userId, fields.type || 'found', fields.title || 'Admin test item', fields.status || 'open',
      fields.is_hidden || 0, fields.photo_path || null, fields.returned_at || null],
  );
  return result.insertId;
}

async function addClaim(itemId, claimantId, status, proofPhoto = null) {
  const [result] = await pool.execute(
    'INSERT INTO claims (item_id, claimant_id, proof, status, proof_photo_path) VALUES (?, ?, ?, ?, ?)',
    [itemId, claimantId, 'A long enough description of the proof.', status, proofPhoto],
  );
  return result.insertId;
}

async function addReport(itemId, reporterId, status = 'pending', reason = 'This looks like a copy of another post.') {
  const [result] = await pool.execute(
    'INSERT INTO reports (item_id, reporter_id, reason, status) VALUES (?, ?, ?, ?)',
    [itemId, reporterId, reason, status],
  );
  return result.insertId;
}

// A real file in the (temporary) upload folder, saved the way the site saves one.
async function storedPhoto() {
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#2440a8' } }).png().toBuffer();
  return savePhoto(await cleanPhoto(png));
}
const exists = (name) => fs.access(path.join(UPLOAD_DIR, name)).then(() => true, () => false);

const post = (agent, url, fields = {}) => agent.post(url).type('form').send({ _csrf: agent.token, ...fields });
const row = async (sql, params) => (await pool.execute(sql, params))[0][0];
const logRows = async (action, targetId) => (await pool.execute(
  'SELECT * FROM admin_actions WHERE action = ? AND target_id = ? ORDER BY id', [action, targetId],
))[0];

let adminAgent;
let studentAgent;

async function cleanUp() {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@admin.test'");
}

beforeAll(async () => {
  await cleanUp();
  admin = await createUser('Ada', 'Admin', 'admin');
  otherAdmin = await createUser('Abe', 'Boss', 'admin');
  student = await createUser('Sam', 'Student');
  owner = await createUser('Olga', 'Owner');
  reporter = await createUser('Rami', 'Reporter');
  adminAgent = await signIn(admin);
  studentAgent = await signIn(student);
});

afterAll(async () => {
  await cleanUp();
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
});

describe('who can open the admin area', () => {
  const pages = ['/admin', '/admin/users', '/admin/items', '/admin/reports'];
  const actions = [
    '/admin/users/1/disable', '/admin/users/1/enable', '/admin/items/1/hide', '/admin/items/1/unhide',
    '/admin/items/1/status', '/admin/items/1/delete', '/admin/reports/1/dismiss', '/admin/reports/1/action',
    '/admin/users/1/reset-2fa',
  ];

  it('sends a visitor to the log in page', async () => {
    for (const url of pages) {
      const res = await request(app).get(url);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/login');
    }
    expect((await request(app).post('/admin/items/1/delete').type('form').send({})).headers.location).toBe('/login');
  });

  it('answers 403 to a student, on every page and every action, even with a valid token', async () => {
    for (const url of pages) expect((await studentAgent.get(url)).status).toBe(403);
    for (const url of actions) expect((await post(studentAgent, url)).status).toBe(403);
  });

  it('lets an admin open every page', async () => {
    for (const url of pages) expect((await adminAgent.get(url)).status).toBe(200);
  });

  it('answers 403 to an admin whose request has no CSRF token, and changes nothing', async () => {
    const itemId = await addItem(owner.id, { title: 'No token item' });
    const reportId = await addReport(itemId, reporter.id);
    const urls = [
      `/admin/users/${student.id}/disable`, `/admin/items/${itemId}/hide`, `/admin/items/${itemId}/status`,
      `/admin/items/${itemId}/delete`, `/admin/reports/${reportId}/dismiss`, `/admin/reports/${reportId}/action`,
    ];
    for (const url of urls) {
      expect((await adminAgent.post(url).type('form').send({ status: 'returned' })).status).toBe(403);
      expect((await adminAgent.post(url).type('form').send({ _csrf: 'wrong', status: 'returned' })).status).toBe(403);
    }
    expect(await row('SELECT is_active FROM users WHERE id = ?', [student.id])).toEqual({ is_active: 1 });
    expect(await row('SELECT status, is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ status: 'open', is_hidden: 0 });
    expect(await row('SELECT status FROM reports WHERE id = ?', [reportId])).toEqual({ status: 'pending' });
    expect((await pool.execute('SELECT id FROM admin_actions WHERE admin_id = ?', [admin.id]))[0]).toEqual([]);
  });

  it('shows the Admin link in the navbar to admins only', async () => {
    expect((await adminAgent.get('/items')).text).toContain('href="/admin"');
    expect((await studentAgent.get('/items')).text).not.toContain('href="/admin"');
  });
});

describe('the dashboard', () => {
  it('counts users, items and reports from the database', async () => {
    const counts = await statsModel.dashboardCounts();
    const [[users]] = await pool.query('SELECT COUNT(*) AS n FROM users');
    const [[items]] = await pool.query('SELECT COUNT(*) AS n FROM items');
    const [[lost]] = await pool.query("SELECT COUNT(*) AS n FROM items WHERE type = 'lost'");
    const [[claims]] = await pool.query("SELECT COUNT(*) AS n FROM claims WHERE status = 'pending'");
    const [[reports]] = await pool.query("SELECT COUNT(*) AS n FROM reports WHERE status = 'pending'");
    expect(counts.users.total).toBe(users.n);
    expect(counts.items.total).toBe(items.n);
    expect(counts.items.lost).toBe(lost.n);
    expect(counts.items.lost + counts.items.found).toBe(items.n);
    expect(counts.items.open + counts.items.claimed + counts.items.returned).toBe(items.n);
    expect(counts.pendingClaims).toBe(claims.n);
    expect(counts.pendingReports).toBe(reports.n);
  });

  it('counts only items returned since the first day of this month', async () => {
    const before = await statsModel.dashboardCounts();
    await addItem(owner.id, { title: 'Returned today', status: 'returned', returned_at: new Date() });
    await addItem(owner.id, { title: 'Returned long ago', status: 'returned', returned_at: '2020-01-15 10:00:00' });
    const after = await statsModel.dashboardCounts();
    expect(after.items.returnedThisMonth).toBe(before.items.returnedThisMonth + 1);
    expect(after.items.returned).toBe(before.items.returned + 2);
  });

  it('marking an item returned stores the day', async () => {
    const itemId = await addItem(owner.id, { title: 'To be returned', status: 'claimed' });
    const agent = await signIn(owner);
    expect((await post(agent, `/items/${itemId}/return`)).status).toBe(302);
    const item = await row('SELECT status, returned_at FROM items WHERE id = ?', [itemId]);
    expect(item.status).toBe('returned');
    expect(item.returned_at).not.toBeNull();
  });

  it('lists the latest admin actions with who did them', async () => {
    const itemId = await addItem(owner.id, { title: 'Logged on the dashboard' });
    await post(adminAgent, `/admin/items/${itemId}/hide`);
    const page = (await adminAgent.get('/admin')).text;
    expect(page).toContain('Hid item &#34;Logged on the dashboard&#34;');
    expect(page).toContain('Ada Admin');
  });

  it('shows how many reports are waiting and links to them', async () => {
    const page = (await adminAgent.get('/admin')).text;
    expect(page).toContain('Reports waiting');
    expect(page).toContain('href="/admin/reports"');
  });
});

describe('managing users', () => {
  it('finds accounts by name or email, and by active or disabled', async () => {
    expect((await adminAgent.get('/admin/users?q=Olga')).text).toContain('olga.owner@admin.test');
    expect((await adminAgent.get('/admin/users?q=olga.owner@admin')).text).toContain('Olga Owner');
    expect((await adminAgent.get('/admin/users?q=Olga')).text).not.toContain('rami.reporter@admin.test');
    // % is not a wildcard: nobody's name contains it
    expect((await adminAgent.get('/admin/users?q=%25')).text).toContain('0 accounts found');
    await pool.execute('UPDATE users SET is_active = FALSE WHERE id = ?', [reporter.id]);
    expect((await adminAgent.get('/admin/users?status=disabled&q=admin.test')).text).toContain('rami.reporter@admin.test');
    expect((await adminAgent.get('/admin/users?status=active&q=admin.test')).text).not.toContain('rami.reporter@admin.test');
    await pool.execute('UPDATE users SET is_active = TRUE WHERE id = ?', [reporter.id]);
  });

  it('never selects or shows a password hash', async () => {
    const page = (await adminAgent.get('/admin/users?q=admin.test')).text;
    expect(page).not.toContain('$2b$');
    expect(page).not.toContain('password_hash');
  });

  it('disables a student: they are logged out at once and cannot log in', async () => {
    const victim = await createUser('Dina', 'Disabled');
    const victimAgent = await signIn(victim);
    expect((await victimAgent.get('/items')).status).toBe(200);

    const res = await post(adminAgent, `/admin/users/${victim.id}/disable`, { back: '/admin/users?q=Dina' });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/admin/users?q=Dina');
    expect(await row('SELECT is_active FROM users WHERE id = ?', [victim.id])).toEqual({ is_active: 0 });

    // The session they already had is no longer accepted.
    const afterwards = await victimAgent.get('/items');
    expect(afterwards.status).toBe(302);
    expect(afterwards.headers.location).toBe('/login');

    const fresh = request.agent(app);
    const _csrf = tokenIn(await fresh.get('/login'));
    await fresh.post('/login').type('form').send({ _csrf, email: victim.email, password: PASSWORD });
    expect((await fresh.get('/login')).text).toContain('This account has been disabled.');
    expect((await fresh.get('/items')).status).toBe(302);

    const entries = await logRows('disable_user', victim.id);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ admin_id: admin.id, target_type: 'user' });
    expect(entries[0].summary).toContain('Dina Disabled');
  });

  it('enables the account again, and the student can log in', async () => {
    const victim = await createUser('Eli', 'Enabled');
    await post(adminAgent, `/admin/users/${victim.id}/disable`);
    const res = await post(adminAgent, `/admin/users/${victim.id}/enable`);
    expect(res.status).toBe(302);

    const agent = await signIn(victim);
    expect((await agent.get('/items')).status).toBe(200);
    expect(await logRows('enable_user', victim.id)).toHaveLength(1);
  });

  it('refuses a double click: one change, one log entry', async () => {
    const victim = await createUser('Dora', 'Double');
    await post(adminAgent, `/admin/users/${victim.id}/disable`);
    const second = await post(adminAgent, `/admin/users/${victim.id}/disable`);
    expect(second.status).toBe(302);
    expect(await logRows('disable_user', victim.id)).toHaveLength(1);
    expect((await adminAgent.get('/admin/users')).text).toContain('That account is already disabled.');
  });

  it('never disables the admin who asks', async () => {
    const res = await post(adminAgent, `/admin/users/${admin.id}/disable`);
    expect(res.status).toBe(302);
    expect(await row('SELECT is_active FROM users WHERE id = ?', [admin.id])).toEqual({ is_active: 1 });
    expect((await adminAgent.get('/admin/users')).text).toContain('You cannot disable your own account.');
    expect(await logRows('disable_user', admin.id)).toEqual([]);
    expect((await adminAgent.get('/items')).status).toBe(200);
  });

  it('does not disable another admin either, and offers no button for one', async () => {
    await post(adminAgent, `/admin/users/${otherAdmin.id}/disable`);
    expect(await row('SELECT is_active FROM users WHERE id = ?', [otherAdmin.id])).toEqual({ is_active: 1 });
    expect((await adminAgent.get('/admin/users')).text).toContain('Admin accounts cannot be disabled or enabled here.');
    const page = (await adminAgent.get('/admin/users?q=abe.boss')).text;
    expect(page).not.toContain(`/admin/users/${otherAdmin.id}/disable`);
  });

  it('answers 404 for an id that is not a number or does not exist', async () => {
    expect((await post(adminAgent, '/admin/users/abc/disable')).status).toBe(404);
    expect((await post(adminAgent, '/admin/users/0/disable')).status).toBe(404);
    const res = await post(adminAgent, '/admin/users/999999999/disable');
    expect(res.status).toBe(302);
    expect((await adminAgent.get('/admin/users')).text).toContain('That account does not exist.');
  });

  it('goes back only to an admin list, never to another address', async () => {
    const victim = await createUser('Bea', 'Back');
    const evil = await post(adminAgent, `/admin/users/${victim.id}/disable`, { back: 'https://evil.example/' });
    expect(evil.headers.location).toBe('/admin/users');
    const slashes = await post(adminAgent, `/admin/users/${victim.id}/enable`, { back: '//evil.example' });
    expect(slashes.headers.location).toBe('/admin/users');
  });
});

describe('managing items', () => {
  it('lists hidden items too, and filters by keyword, type, status and visibility', async () => {
    const visible = await addItem(owner.id, { title: 'Visible filterable', type: 'lost' });
    const hidden = await addItem(owner.id, { title: 'Hidden filterable', is_hidden: 1, status: 'claimed' });
    const flagged = await addItem(owner.id, { title: 'Flagged filterable' });
    await addReport(flagged, reporter.id);

    const all = (await adminAgent.get('/admin/items?q=filterable')).text;
    expect(all).toContain('Visible filterable');
    expect(all).toContain('Hidden filterable');
    expect(all).toContain('Hidden by admin');

    const onlyHidden = (await adminAgent.get('/admin/items?q=filterable&visibility=hidden')).text;
    expect(onlyHidden).toContain('Hidden filterable');
    expect(onlyHidden).not.toContain('Visible filterable');

    const onlyVisible = (await adminAgent.get('/admin/items?q=filterable&visibility=visible')).text;
    expect(onlyVisible).not.toContain('Hidden filterable');

    const onlyFlagged = (await adminAgent.get('/admin/items?q=filterable&visibility=flagged')).text;
    expect(onlyFlagged).toContain('Flagged filterable');
    expect(onlyFlagged).not.toContain('Visible filterable');
    expect(onlyFlagged).toContain('1 pending report');

    const lost = (await adminAgent.get('/admin/items?q=filterable&type=lost')).text;
    expect(lost).toContain('Visible filterable');
    expect(lost).not.toContain('Flagged filterable');

    const claimed = (await adminAgent.get('/admin/items?q=filterable&status=claimed')).text;
    expect(claimed).toContain('Hidden filterable');
    expect(claimed).not.toContain('Visible filterable');
    expect([visible, hidden, flagged]).toHaveLength(3);
  });

  it('treats % and _ in the keyword as plain characters', async () => {
    await addItem(owner.id, { title: 'Sale 100% cotton' });
    await addItem(owner.id, { title: 'Sale 1000 items' });
    const page = (await adminAgent.get('/admin/items?q=100%25')).text;
    expect(page).toContain('Sale 100% cotton');
    expect(page).not.toContain('Sale 1000 items');
  });

  it('ignores a filter value that is not in the list', async () => {
    const res = await adminAgent.get('/admin/items?status=bogus&type=%27%20OR%201%3D1--&visibility=x&page=-5');
    expect(res.status).toBe(200);
  });

  it('hides an item: students get a 404 and browse leaves it out, its owner and admins still see it', async () => {
    const itemId = await addItem(owner.id, { title: 'Soon hidden thing' });
    const ownerAgent = await signIn(owner);
    expect((await studentAgent.get(`/items/${itemId}`)).status).toBe(200);

    expect((await post(adminAgent, `/admin/items/${itemId}/hide`)).status).toBe(302);

    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 1 });
    expect((await studentAgent.get(`/items/${itemId}`)).status).toBe(404);
    expect((await studentAgent.get('/items?q=Soon+hidden')).text).not.toContain('Soon hidden thing');
    expect((await ownerAgent.get(`/items/${itemId}`)).status).toBe(200);
    expect((await adminAgent.get(`/items/${itemId}`)).status).toBe(200);
    const entries = await logRows('hide_item', itemId);
    expect(entries).toHaveLength(1);
    expect(entries[0].summary).toBe('Hid item "Soon hidden thing"');
  });

  it('shows it again when unhidden, and refuses to hide twice', async () => {
    const itemId = await addItem(owner.id, { title: 'Hidden twice' });
    await post(adminAgent, `/admin/items/${itemId}/hide`);
    await post(adminAgent, `/admin/items/${itemId}/hide`);
    expect(await logRows('hide_item', itemId)).toHaveLength(1);
    expect((await adminAgent.get('/admin/items')).text).toContain('That item is already hidden.');

    await post(adminAgent, `/admin/items/${itemId}/unhide`);
    expect((await studentAgent.get(`/items/${itemId}`)).status).toBe(200);
    expect(await logRows('unhide_item', itemId)).toHaveLength(1);
  });

  describe('the status override', () => {
    it('moves an item to returned and stores the day, and back to claimed clears it', async () => {
      const itemId = await addItem(owner.id, { title: 'Override one' });
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'returned' });
      let item = await row('SELECT status, returned_at FROM items WHERE id = ?', [itemId]);
      expect(item.status).toBe('returned');
      expect(item.returned_at).not.toBeNull();

      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'claimed' });
      item = await row('SELECT status, returned_at FROM items WHERE id = ?', [itemId]);
      expect(item).toEqual({ status: 'claimed', returned_at: null });

      const entries = await logRows('set_status', itemId);
      expect(entries.map((entry) => entry.summary)).toEqual([
        'Changed "Override one" from open to returned',
        'Changed "Override one" from returned to claimed',
      ]);
    });

    it('rejects the approved claim when an item goes back to open, and keeps the other claims', async () => {
      const itemId = await addItem(owner.id, { title: 'Back to open', status: 'claimed' });
      const approved = await addClaim(itemId, student.id, 'approved');
      const rejected = await addClaim(itemId, reporter.id, 'rejected');

      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'open' });

      expect(await row('SELECT status FROM items WHERE id = ?', [itemId])).toEqual({ status: 'open' });
      expect((await row('SELECT status, decided_at FROM claims WHERE id = ?', [approved])).status).toBe('rejected');
      expect((await row('SELECT status FROM claims WHERE id = ?', [rejected])).status).toBe('rejected');
      expect((await logRows('set_status', itemId))[0].summary).toContain('and rejected its approved claim');
      // The old claimant no longer gets the finder's contact details.
      const claimant = await signIn(student);
      expect((await claimant.get(`/items/${itemId}`)).text).not.toContain('owner@admin.test');
    });

    it('leaves claims alone when the item goes forward', async () => {
      const itemId = await addItem(owner.id, { title: 'Forward', status: 'claimed' });
      const approved = await addClaim(itemId, student.id, 'approved');
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'returned' });
      expect((await row('SELECT status FROM claims WHERE id = ?', [approved])).status).toBe('approved');
    });

    it('refuses a status that is not open, claimed or returned, and the same status again', async () => {
      const itemId = await addItem(owner.id, { title: 'Refused status' });
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'deleted' });
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: '' });
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: ['open', 'returned'] });
      await post(adminAgent, `/admin/items/${itemId}/status`, { status: 'open' });
      expect(await row('SELECT status FROM items WHERE id = ?', [itemId])).toEqual({ status: 'open' });
      expect(await logRows('set_status', itemId)).toEqual([]);
    });
  });

  describe('deleting', () => {
    it('removes the item, its claims, reports and both kinds of photo, and keeps the log line', async () => {
      const itemPhoto = await storedPhoto();
      const proofPhoto = await storedPhoto();
      const otherProof = await storedPhoto();
      const itemId = await addItem(owner.id, { title: 'Delete me', photo_path: itemPhoto });
      await addClaim(itemId, student.id, 'pending', proofPhoto);
      await addClaim(itemId, reporter.id, 'rejected', otherProof);
      await addClaim(itemId, otherAdmin.id, 'pending');
      const reportId = await addReport(itemId, reporter.id);
      await pool.execute(
        "INSERT INTO notifications (user_id, item_id, type, message) VALUES (?, ?, 'new_claim', 'Someone claimed it')",
        [owner.id, itemId],
      );
      expect(await Promise.all([itemPhoto, proofPhoto, otherProof].map(exists))).toEqual([true, true, true]);

      const res = await post(adminAgent, `/admin/items/${itemId}/delete`, { back: '/admin/items?q=Delete' });
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/admin/items?q=Delete');

      expect(await row('SELECT id FROM items WHERE id = ?', [itemId])).toBeUndefined();
      expect((await pool.execute('SELECT id FROM claims WHERE item_id = ?', [itemId]))[0]).toEqual([]);
      expect(await row('SELECT id FROM reports WHERE id = ?', [reportId])).toBeUndefined();
      expect(await Promise.all([itemPhoto, proofPhoto, otherProof].map(exists))).toEqual([false, false, false]);
      // The notification stays for its owner, without a link to the deleted item.
      expect(await row("SELECT item_id FROM notifications WHERE message = 'Someone claimed it'")).toEqual({ item_id: null });

      const entries = await logRows('delete_item', itemId);
      expect(entries).toHaveLength(1);
      expect(entries[0].summary).toBe('Deleted item "Delete me" by Olga Owner');
      expect((await adminAgent.get(`/items/${itemId}`)).status).toBe(404);
    });

    it('deletes an item that is claimed or returned, which its owner could not', async () => {
      const itemId = await addItem(owner.id, { title: 'Delete claimed', status: 'claimed' });
      await post(adminAgent, `/admin/items/${itemId}/delete`);
      expect(await row('SELECT id FROM items WHERE id = ?', [itemId])).toBeUndefined();
    });

    it('says so when the item is already gone, and writes no entry', async () => {
      const res = await post(adminAgent, '/admin/items/999999999/delete');
      expect(res.status).toBe(302);
      expect((await adminAgent.get('/admin/items')).text).toContain('That item does not exist.');
      expect(await logRows('delete_item', 999999999)).toEqual([]);
    });

    it('survives a photo file that is already missing', async () => {
      const itemId = await addItem(owner.id, { title: 'Missing file', photo_path: 'does-not-exist.png' });
      await post(adminAgent, `/admin/items/${itemId}/delete`);
      expect(await row('SELECT id FROM items WHERE id = ?', [itemId])).toBeUndefined();
    });
  });

  it('writes the change and its log entry together: a failing log entry undoes the change', async () => {
    const itemId = await addItem(owner.id, { title: 'All or nothing' });
    const spy = jest.spyOn(adminLog, 'record').mockRejectedValueOnce(new Error('log table is broken'));
    await expect(adminService.setItemHidden({ id: admin.id }, itemId, true)).rejects.toThrow('log table is broken');
    spy.mockRestore();
    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 0 });
    expect(await logRows('hide_item', itemId)).toEqual([]);
  });

  it('keeps a deleted item\'s photos if the delete itself fails', async () => {
    const photo = await storedPhoto();
    const itemId = await addItem(owner.id, { title: 'Delete fails', photo_path: photo });
    const spy = jest.spyOn(adminLog, 'record').mockRejectedValueOnce(new Error('log table is broken'));
    await expect(adminService.deleteItem({ id: admin.id }, itemId)).rejects.toThrow();
    spy.mockRestore();
    expect(await row('SELECT id FROM items WHERE id = ?', [itemId])).toBeDefined();
    expect(await exists(photo)).toBe(true);
  });
});

describe('reviewing suspicious reports', () => {
  it('lists waiting reports with the item, the reason and the reporter, for admins', async () => {
    const itemId = await addItem(owner.id, { title: 'Doubtful post' });
    await addReport(itemId, reporter.id, 'pending', 'The photo is taken from a website.');
    const page = (await adminAgent.get('/admin/reports')).text;
    expect(page).toContain('Doubtful post');
    expect(page).toContain('The photo is taken from a website.');
    expect(page).toContain('Rami Reporter');
    expect(page).toContain('rami.reporter@admin.test');
  });

  it('never shows the reporter to anyone else: not the owner, not another student', async () => {
    const itemId = await addItem(owner.id, { title: 'Reporter stays private' });
    await addReport(itemId, reporter.id);
    for (const user of [owner, student]) {
      const page = (await (await signIn(user)).get(`/items/${itemId}`)).text;
      expect(page).not.toContain('Rami Reporter');
      expect(page).not.toContain('rami.reporter@admin.test');
    }
  });

  it('shows waiting reports first by default, and the others on request', async () => {
    const waiting = await addItem(owner.id, { title: 'Report group waiting' });
    const dismissed = await addItem(owner.id, { title: 'Report group dismissed' });
    await addReport(waiting, reporter.id, 'pending');
    await addReport(dismissed, reporter.id, 'dismissed');

    const defaultPage = (await adminAgent.get('/admin/reports')).text;
    expect(defaultPage).toContain('Report group waiting');
    expect(defaultPage).not.toContain('Report group dismissed');
    expect((await adminAgent.get('/admin/reports?status=dismissed')).text).toContain('Report group dismissed');
    const all = (await adminAgent.get('/admin/reports?status=all')).text;
    expect(all).toContain('Report group waiting');
    expect(all).toContain('Report group dismissed');
    expect((await adminAgent.get('/admin/reports?status=nonsense')).status).toBe(200);
  });

  it('dismisses a report: the item stays as it was, and the entry is logged', async () => {
    const itemId = await addItem(owner.id, { title: 'Dismiss this' });
    const reportId = await addReport(itemId, reporter.id);
    const res = await post(adminAgent, `/admin/reports/${reportId}/dismiss`);
    expect(res.status).toBe(302);
    expect(await row('SELECT status FROM reports WHERE id = ?', [reportId])).toEqual({ status: 'dismissed' });
    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 0 });
    expect((await logRows('dismiss_report', reportId))[0].summary).toBe(`Dismissed report #${reportId} on "Dismiss this"`);
  });

  it('takes action: hides the item and closes every waiting report on it, but not other items\'', async () => {
    const itemId = await addItem(owner.id, { title: 'Act on this' });
    const elsewhere = await addItem(owner.id, { title: 'Not this one' });
    const first = await addReport(itemId, reporter.id);
    const second = await addReport(itemId, student.id);
    const unrelated = await addReport(elsewhere, reporter.id);

    await post(adminAgent, `/admin/reports/${first}/action`);

    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 1 });
    expect(await row('SELECT status FROM reports WHERE id = ?', [first])).toEqual({ status: 'actioned' });
    expect(await row('SELECT status FROM reports WHERE id = ?', [second])).toEqual({ status: 'actioned' });
    expect(await row('SELECT status FROM reports WHERE id = ?', [unrelated])).toEqual({ status: 'pending' });
    expect((await studentAgent.get(`/items/${itemId}`)).status).toBe(404);
    expect((await logRows('action_report', first))[0].summary).toBe(`Hid "Act on this" after report #${first} (1 other report closed with it)`);
  });

  it('decides a report once: the second click changes nothing and logs nothing', async () => {
    const itemId = await addItem(owner.id, { title: 'Decide once' });
    const reportId = await addReport(itemId, reporter.id);
    await post(adminAgent, `/admin/reports/${reportId}/dismiss`);
    await post(adminAgent, `/admin/reports/${reportId}/action`);
    await post(adminAgent, `/admin/reports/${reportId}/dismiss`);

    expect(await row('SELECT status FROM reports WHERE id = ?', [reportId])).toEqual({ status: 'dismissed' });
    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 0 });
    expect(await logRows('dismiss_report', reportId)).toHaveLength(1);
    expect(await logRows('action_report', reportId)).toEqual([]);
    expect((await adminAgent.get('/admin/reports')).text).toContain('That report was already reviewed.');
  });

  it('handles a handover problem: no Hide item, "Mark as handled", and a link to manage the item', async () => {
    const itemId = await addItem(owner.id, { title: 'Handover trouble', status: 'claimed' });
    const reportId = await addReport(itemId, reporter.id);
    await pool.execute("UPDATE reports SET kind = 'handover' WHERE id = ?", [reportId]);

    const page = (await adminAgent.get('/admin/reports')).text;
    expect(page).toContain('Handover problem');
    expect(page).toContain(`href="/admin/items?id=${itemId}"`);
    expect(page).not.toContain(`/admin/reports/${reportId}/action`);
    expect((await adminAgent.get(`/admin/items?id=${itemId}`)).text).toContain('1 item found');

    // a forged "hide" is refused, so the claimant keeps the finder's contact details
    await post(adminAgent, `/admin/reports/${reportId}/action`);
    expect(await row('SELECT is_hidden FROM items WHERE id = ?', [itemId])).toEqual({ is_hidden: 0 });
    expect(await row('SELECT status FROM reports WHERE id = ?', [reportId])).toEqual({ status: 'pending' });

    await post(adminAgent, `/admin/reports/${reportId}/dismiss`);
    expect(await row('SELECT status FROM reports WHERE id = ?', [reportId])).toEqual({ status: 'dismissed' });
    expect((await logRows('dismiss_report', reportId))[0].summary).toBe(`Marked handover problem #${reportId} on "Handover trouble" as handled`);
  });

  it('answers 404 for a report id that is not a number', async () => {
    expect((await post(adminAgent, '/admin/reports/x/dismiss')).status).toBe(404);
  });

  it('shows an empty message when a list has no rows', async () => {
    expect((await adminAgent.get('/admin/reports?status=actioned&page=1')).status).toBe(200);
    expect((await adminAgent.get('/admin/items?q=zzqqxx')).text).toContain('No items match');
    expect((await adminAgent.get('/admin/users?q=zzqqxx')).text).toContain('No accounts match');
  });
});

describe('the pages escape what users typed', () => {
  it('shows an item title with markup as text on every admin page', async () => {
    const itemId = await addItem(owner.id, { title: '<script>alert(1)</script>' });
    await addReport(itemId, reporter.id, 'pending', '<img src=x onerror=alert(1)> is a fake post');
    await post(adminAgent, `/admin/items/${itemId}/hide`);
    for (const url of ['/admin', '/admin/items?visibility=hidden', '/admin/reports?status=all']) {
      const page = (await adminAgent.get(url)).text;
      expect(page).not.toContain('<script>alert(1)</script>');
      expect(page).not.toContain('<img src=x');
    }
  });

  it('pages: an absurd page number gives a message, not an error', async () => {
    const res = await adminAgent.get('/admin/items?page=99999');
    expect(res.status).toBe(200);
    expect(res.text).toContain('There is no page 99999');
  });
});

describe('resetting two-factor login', () => {
  const turnOn = async (userId) => {
    await pool.execute("UPDATE users SET totp_enabled = TRUE, totp_secret = 'x', totp_last_counter = 1 WHERE id = ?", [userId]);
    await pool.execute("INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, 'x')", [userId]);
  };
  const state = (userId) => row(
    `SELECT totp_enabled, totp_secret, session_version,
            (SELECT COUNT(*) FROM recovery_codes WHERE user_id = users.id) AS codes
     FROM users WHERE id = ?`,
    [userId],
  );
  const reset = (userId, fields = { confirm: '1' }) => post(adminAgent, `/admin/users/${userId}/reset-2fa`, fields);
  const message = async () => (await adminAgent.get('/admin/users')).text;

  it('turns it off, removes the codes, ends their sessions and logs it', async () => {
    const user = await createUser('Lara', 'Lostphone');
    const agent = await signIn(user);
    await turnOn(user.id);
    expect(await message()).toContain(`/admin/users/${user.id}/reset-2fa`);

    await reset(user.id);
    expect(await state(user.id)).toMatchObject({ totp_enabled: 0, totp_secret: null, session_version: 1, codes: 0 });
    expect((await agent.get('/items')).headers.location).toBe('/login');
    expect(await logRows('reset_two_factor', user.id)).toHaveLength(1);
    const [events] = await pool.execute("SELECT detail FROM security_events WHERE event = 'admin_reset_two_factor' AND user_id = ?", [admin.id]);
    expect(events.map((event) => event.detail)).toContain(`account #${user.id}`);
    expect(await message()).not.toContain(`/admin/users/${user.id}/reset-2fa`);
  });

  it('changes nothing without the confirmation', async () => {
    const user = await createUser('Nora', 'Notconfirmed');
    await turnOn(user.id);
    await reset(user.id, {});

    expect(await state(user.id)).toMatchObject({ totp_enabled: 1, session_version: 0, codes: 1 });
    expect(await message()).toContain('Tick the box to confirm');
  });

  it('is never allowed on an admin account, the own one included', async () => {
    for (const target of [otherAdmin, admin]) {
      await turnOn(target.id);
      expect(await message()).not.toContain(`/admin/users/${target.id}/reset-2fa`);
      await reset(target.id);
      expect(await state(target.id)).toMatchObject({ totp_enabled: 1, codes: 1 });
      expect(await logRows('reset_two_factor', target.id)).toHaveLength(0);
      await pool.execute('UPDATE users SET totp_enabled = FALSE, totp_secret = NULL, totp_last_counter = NULL WHERE id = ?', [target.id]);
      await pool.execute('DELETE FROM recovery_codes WHERE user_id = ?', [target.id]);
    }
  });

  it('logs nothing for an account without two-factor login', async () => {
    const user = await createUser('Wafa', 'Without');
    await reset(user.id);
    expect(await message()).toContain('does not have two-factor login');
    expect(await logRows('reset_two_factor', user.id)).toHaveLength(0);
  });
});
