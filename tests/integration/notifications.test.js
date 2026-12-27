const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');

const PASSWORD = 'password123';
const PROOF = 'It has a sticker of a red fox on the back.';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

let finder;
let claimant;
let rival;
let owner;
let stranger;
let everyone;

async function signIn(first, last) {
  const email = `${first}.${last}@notif.test`.toLowerCase();
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)',
    [first, last, email, await bcrypt.hash(PASSWORD, 4)],
  );
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/items/new'));
  agent.id = result.insertId;
  return agent;
}

const FIELDS = {
  type: 'found',
  title: 'Black wallet',
  category: 'Keys',
  color: 'Black',
  campus: 'Main Campus',
  building: 'Building D',
  spot: 'Classroom',
  room: '',
  event_date: '2026-11-01',
  description: 'Found near the desks.',
};

// Inserts an item directly (fast, and it does not trigger match alerts).
async function addItem(userId, fields = {}) {
  const item = { ...FIELDS, room: null, ...fields };
  const [result] = await pool.execute(
    `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, room,
       event_date, description, status, is_hidden)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, item.type, item.title, item.category, item.color, item.campus, item.building,
      item.spot, item.room, item.event_date, item.description, item.status || 'open', item.is_hidden || 0],
  );
  return result.insertId;
}

// Reports an item through the form, which is what triggers the match alerts.
const reportItem = (agent, fields = {}) => agent.post('/items').type('form').send({ _csrf: agent.token, ...FIELDS, ...fields });
const post = (agent, url, fields = {}) => agent.post(url).type('form').send({ _csrf: agent.token, ...fields });
const claim = (agent, itemId, proof = PROOF) => post(agent, `/items/${itemId}/claims`, { proof });
const notesOf = async (agent) => (await pool.execute('SELECT * FROM notifications WHERE user_id = ? ORDER BY id', [agent.id]))[0];
const addClaim = async (itemId, claimantId) => (await pool.execute(
  'INSERT INTO claims (item_id, claimant_id, proof) VALUES (?, ?, ?)',
  [itemId, claimantId, 'Some proof of ownership'],
))[0].insertId;
const itemIdFrom = (res) => Number(res.headers.location.match(/^\/items\/(\d+)$/)[1]);

async function cleanUp() {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@notif.test'");
}

beforeAll(async () => {
  await cleanUp();
  finder = await signIn('Fiona', 'Finder');
  claimant = await signIn('Carl', 'Claimant');
  rival = await signIn('Rita', 'Rival');
  owner = await signIn('Omar', 'Owner');
  stranger = await signIn('Sam', 'Stranger');
  everyone = [finder, claimant, rival, owner, stranger].map((agent) => agent.id);
});

afterAll(async () => {
  await cleanUp();
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
});

// Each test starts clean: items left by an earlier test would match the new ones.
beforeEach(async () => {
  await pool.query('DELETE FROM items WHERE user_id IN (?)', [everyone]);
  await pool.query('DELETE FROM notifications WHERE user_id IN (?)', [everyone]);
});

describe('a new claim', () => {
  it('notifies the finder, and nobody else', async () => {
    const itemId = await addItem(finder.id, { title: 'Wallet with a claim' });
    await claim(claimant, itemId);

    const [note, ...rest] = await notesOf(finder);
    expect(rest).toEqual([]);
    expect(note).toMatchObject({ type: 'new_claim', item_id: itemId, is_read: 0 });
    expect(note.message).toBe('Carl Claimant claimed your found item "Wallet with a claim".');
    expect(await notesOf(claimant)).toEqual([]);
    expect(await notesOf(stranger)).toEqual([]);
  });

  it('notifies the finder of each claim', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    await claim(rival, itemId);
    expect((await notesOf(finder)).map((note) => note.type)).toEqual(['new_claim', 'new_claim']);
  });

  it.each([
    ['their own item', async () => ({ agent: finder, itemId: await addItem(finder.id) })],
    ['a lost item', async () => ({ agent: claimant, itemId: await addItem(finder.id, { type: 'lost' }) })],
    ['a claimed item', async () => ({ agent: claimant, itemId: await addItem(finder.id, { status: 'claimed' }) })],
    ['a hidden item', async () => ({ agent: claimant, itemId: await addItem(finder.id, { is_hidden: 1 }) })],
  ])('creates nothing when claiming %s is refused', async (_, setup) => {
    const { agent, itemId } = await setup();
    await claim(agent, itemId);
    expect(await notesOf(finder)).toEqual([]);
  });

  it('creates nothing for a proof that is too short, and one notification for a repeated claim', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId, 'short');
    expect(await notesOf(finder)).toEqual([]);
    await claim(claimant, itemId);
    await claim(claimant, itemId);
    expect(await notesOf(finder)).toHaveLength(1);
  });
});

describe('the finder decides', () => {
  it('tells the claimant when the claim is approved, and the others when theirs is rejected with it', async () => {
    const itemId = await addItem(finder.id, { title: 'Decided wallet' });
    const winning = await addClaim(itemId, claimant.id);
    await addClaim(itemId, rival.id);
    await post(finder, `/claims/${winning}/approve`);

    const approvedNotes = await notesOf(claimant);
    expect(approvedNotes).toHaveLength(1);
    expect(approvedNotes[0]).toMatchObject({ type: 'claim_approved', item_id: itemId });
    expect(approvedNotes[0].message).toBe('Your claim on "Decided wallet" was approved. Open it to contact the finder.');

    const rejectedNotes = await notesOf(rival);
    expect(rejectedNotes).toHaveLength(1);
    expect(rejectedNotes[0]).toMatchObject({ type: 'claim_rejected', item_id: itemId });
    expect(rejectedNotes[0].message).toBe('Your claim on "Decided wallet" was not accepted.');
    // The finder made the decision, so is not told about it.
    expect(await notesOf(finder)).toEqual([]);
    expect(await notesOf(stranger)).toEqual([]);
  });

  it('tells the claimant when the finder rejects the claim, and nobody else', async () => {
    const itemId = await addItem(finder.id);
    const first = await addClaim(itemId, claimant.id);
    await addClaim(itemId, rival.id);
    await post(finder, `/claims/${first}/reject`);
    expect((await notesOf(claimant)).map((note) => note.type)).toEqual(['claim_rejected']);
    expect(await notesOf(rival)).toEqual([]);
  });

  it('sends nothing when the decision is refused, and nothing again when it was already made', async () => {
    const itemId = await addItem(finder.id);
    const id = await addClaim(itemId, claimant.id);
    // Someone else, or the claimant, may not decide.
    await post(stranger, `/claims/${id}/approve`);
    await post(claimant, `/claims/${id}/approve`);
    expect(await notesOf(claimant)).toEqual([]);
    await post(finder, `/claims/${id}/approve`);
    await post(finder, `/claims/${id}/approve`);
    await post(finder, `/claims/${id}/reject`);
    expect(await notesOf(claimant)).toHaveLength(1);
  });
});

describe('a new item that matches', () => {
  it('tells the owner of a matching lost item about a new found item', async () => {
    await addItem(owner.id, { type: 'lost', title: 'My lost key' });
    const res = await reportItem(finder, { title: 'Key from the classroom' });
    const foundId = itemIdFrom(res);

    const notes = await notesOf(owner);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'match', item_id: foundId });
    expect(notes[0].message).toBe('A new found report, "Key from the classroom", may match your lost item "My lost key" (95% match).');
    // The student who just reported it is not told about their own report.
    expect(await notesOf(finder)).toEqual([]);
    expect(await notesOf(stranger)).toEqual([]);
  });

  it('tells the finder of a matching found item about a new lost report (both directions)', async () => {
    await addItem(finder.id, { type: 'found', title: 'Key I found' });
    const lostId = itemIdFrom(await reportItem(owner, { type: 'lost', title: 'I lost a key' }));
    const notes = await notesOf(finder);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'match', item_id: lostId });
    expect(notes[0].message).toBe('A new lost report, "I lost a key", may match your found item "Key I found" (95% match).');
  });

  it('opens the new item, so the owner can compare', async () => {
    await addItem(owner.id, { type: 'lost' });
    const foundId = itemIdFrom(await reportItem(finder));
    const [note] = await notesOf(owner);
    const res = await post(owner, `/notifications/${note.id}/open`);
    expect(res.headers.location).toBe(`/items/${foundId}`);
  });

  it('stays quiet below 60 points', async () => {
    // Another category, another color, another building and another week: nothing in common.
    await addItem(owner.id, {
      type: 'lost', category: 'Clothing', color: 'Pink', building: 'Building A', event_date: '2026-03-01',
    });
    await reportItem(finder);
    expect(await notesOf(owner)).toEqual([]);
  });

  it('notifies at exactly 60 points', async () => {
    // Category 40 + color 20 only: another building and a date too far apart.
    await addItem(owner.id, { type: 'lost', building: 'Building A', event_date: '2026-10-01' });
    await reportItem(finder);
    expect(await notesOf(owner)).toHaveLength(1);
  });

  it('does not notify for hidden, claimed or returned items, or for the same student', async () => {
    await addItem(owner.id, { type: 'lost', is_hidden: 1 });
    await addItem(owner.id, { type: 'lost', status: 'claimed' });
    await addItem(owner.id, { type: 'lost', status: 'returned' });
    await addItem(finder.id, { type: 'lost' });
    await reportItem(finder);
    expect(await notesOf(owner)).toEqual([]);
    expect(await notesOf(finder)).toEqual([]);
  });

  it('does not match items of the same type', async () => {
    await addItem(owner.id, { type: 'found' });
    await reportItem(finder);
    expect(await notesOf(owner)).toEqual([]);
  });

  it('tells the owner of every matching item, not only the best five', async () => {
    for (let index = 0; index < 7; index += 1) await addItem(owner.id, { type: 'lost', title: `Lost key ${index}` });
    await reportItem(finder);
    expect(await notesOf(owner)).toHaveLength(7);
  });

  it('tells each owner of a matching item', async () => {
    await addItem(owner.id, { type: 'lost' });
    await addItem(stranger.id, { type: 'lost' });
    await reportItem(finder);
    expect(await notesOf(owner)).toHaveLength(1);
    expect(await notesOf(stranger)).toHaveLength(1);
  });

  it('creates nothing when the report is refused', async () => {
    await addItem(owner.id, { type: 'lost' });
    await reportItem(finder, { title: '' });
    await reportItem(finder, { category: 'Not a category' });
    await finder.post('/items').type('form').send({ ...FIELDS });
    expect(await notesOf(owner)).toEqual([]);
  });

  it('copes with a very long Arabic title: the message still fits the column', async () => {
    await addItem(owner.id, { type: 'lost', title: 'مفتاح سيارة' });
    const res = await reportItem(finder, { title: 'ك'.repeat(120) });
    expect(res.status).toBe(302);
    const [note] = await notesOf(owner);
    expect(Array.from(note.message).length).toBeLessThanOrEqual(255);
  });
});

describe('the notifications page and the bell', () => {
  const pageWithNavbar = async (agent) => (await agent.get('/items')).text;

  it('shows only your own notifications, newest first', async () => {
    const itemId = await addItem(finder.id, { title: 'Finder wallet' });
    await claim(claimant, itemId);
    await pool.execute("INSERT INTO notifications (user_id, item_id, type, message) VALUES (?, ?, 'match', 'Newer one')", [finder.id, itemId]);

    const page = (await finder.get('/notifications')).text;
    expect(page).toContain('Carl Claimant claimed your found item');
    expect(page.indexOf('Newer one')).toBeLessThan(page.indexOf('Carl Claimant claimed'));
    const other = (await stranger.get('/notifications')).text;
    expect(other).not.toContain('Carl Claimant');
    expect(other).toContain('all caught up');
  });

  it('escapes what users typed in a title or name', async () => {
    const itemId = await addItem(finder.id, { title: '<script>alert(1)</script>' });
    await claim(claimant, itemId);
    const page = (await finder.get('/notifications')).text;
    expect(page).not.toContain('<script>alert(1)</script>');
    expect(page).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('shows the unread count on the bell, and nothing when there is none', async () => {
    const empty = await pageWithNavbar(finder);
    expect(empty).not.toContain('bell-count');
    expect(empty).toContain('aria-label="Notifications"');

    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    await claim(rival, itemId);
    const page = await pageWithNavbar(finder);
    expect(page).toContain('aria-label="Notifications, 2 unread"');
    expect(page).toMatch(/class="bell-count"[^>]*>2</);
  });

  it('shows 9+ for ten or more', async () => {
    const itemId = await addItem(finder.id);
    const rows = Array.from({ length: 12 }, (_, index) => [finder.id, itemId, 'match', `n${index}`]);
    await pool.query('INSERT INTO notifications (user_id, item_id, type, message) VALUES ?', [rows]);
    const page = await pageWithNavbar(finder);
    expect(page).toMatch(/class="bell-count"[^>]*>9\+</);
    expect(page).toContain('Notifications, 12 unread');
  });

  it('shows no bell to a visitor who is not logged in, and sends them to log in', async () => {
    expect((await request(app).get('/')).text).not.toContain('class="bell"');
    const res = await request(app).get('/notifications');
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login/);
  });

  it('opening a notification marks it read, lowers the count and goes to the item', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    await claim(rival, itemId);
    const [first] = await notesOf(finder);

    const res = await post(finder, `/notifications/${first.id}/open`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/items/${itemId}`);
    const after = await notesOf(finder);
    expect(after[0].is_read).toBe(1);
    expect(after[1].is_read).toBe(0);
    expect(await pageWithNavbar(finder)).toContain('Notifications, 1 unread');
  });

  it('goes back to the list when the item no longer exists', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    const [note] = await notesOf(finder);
    await post(finder, `/items/${itemId}/delete`);
    expect((await notesOf(finder))[0].item_id).toBeNull();
    const res = await post(finder, `/notifications/${note.id}/open`);
    expect(res.headers.location).toBe('/notifications');
  });

  it("will not open or mark another student's notification", async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    const [note] = await notesOf(finder);

    expect((await post(stranger, `/notifications/${note.id}/open`)).status).toBe(404);
    expect((await notesOf(finder))[0].is_read).toBe(0);
    expect((await post(finder, '/notifications/999999999/open')).status).toBe(404);
    expect((await post(finder, '/notifications/abc/open')).status).toBe(404);
  });

  it('needs a CSRF token and a login to open a notification or mark all as read', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    const [note] = await notesOf(finder);

    expect((await finder.post(`/notifications/${note.id}/open`).type('form').send({})).status).toBe(403);
    expect((await finder.post('/notifications/read-all').type('form').send({})).status).toBe(403);
    const visitor = await request(app).post(`/notifications/${note.id}/open`).type('form').send({});
    expect([302, 403]).toContain(visitor.status);
    expect((await notesOf(finder))[0].is_read).toBe(0);
  });

  it('does not change anything on a GET', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    const [note] = await notesOf(finder);
    expect((await finder.get(`/notifications/${note.id}/open`)).status).toBe(404);
    await finder.get('/notifications');
    expect((await notesOf(finder))[0].is_read).toBe(0);
  });

  it('marks all of your notifications as read, and only yours', async () => {
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    await claim(rival, itemId);
    await pool.execute("INSERT INTO notifications (user_id, item_id, type, message) VALUES (?, ?, 'match', 'For the stranger')", [stranger.id, itemId]);

    const res = await post(finder, '/notifications/read-all');
    expect(res.headers.location).toBe('/notifications');
    expect((await notesOf(finder)).every((note) => note.is_read === 1)).toBe(true);
    expect((await notesOf(stranger))[0].is_read).toBe(0);
    expect(await pageWithNavbar(finder)).not.toContain('bell-count');
    expect((await finder.get('/notifications')).text).not.toContain('Mark all as read');
  });

  it('offers Mark all as read only when something is unread', async () => {
    expect((await finder.get('/notifications')).text).not.toContain('Mark all as read');
    const itemId = await addItem(finder.id);
    await claim(claimant, itemId);
    expect((await finder.get('/notifications')).text).toContain('Mark all as read');
  });

  it('shows an icon for each kind of notification', async () => {
    const itemId = await addItem(finder.id);
    const rows = ['new_claim', 'claim_approved', 'claim_rejected', 'match'].map((type) => [finder.id, itemId, type, `A ${type} message`]);
    await pool.query('INSERT INTO notifications (user_id, item_id, type, message) VALUES ?', [rows]);

    const page = (await finder.get('/notifications')).text;
    ['new_claim', 'claim_approved', 'claim_rejected', 'match'].forEach((type) => {
      expect(page).toContain(`notification-icon notification-icon-${type}`);
    });
    expect(page).toContain('icon-inbox');
    expect(page).toContain('icon-check-circle');
    expect(page).toContain('icon-x-circle');
    expect(page).toContain('icon-link');
    // The icons only decorate: the words say the same thing.
    expect(page.match(/<svg class="icon[^>]*aria-hidden="true"/g).length).toBeGreaterThanOrEqual(4);
  });

  it('marks unread notifications with a dot and a hidden "Unread" label, and read ones without', async () => {
    const itemId = await addItem(finder.id);
    await pool.query("INSERT INTO notifications (user_id, item_id, type, message, is_read) VALUES (?, ?, 'match', 'Seen already', 1), (?, ?, 'match', 'Not seen yet', 0)", [finder.id, itemId, finder.id, itemId]);

    const page = (await finder.get('/notifications')).text;
    const rows = page.split('<li class="notification').slice(1);
    const unread = rows.find((row) => row.includes('Not seen yet'));
    const read = rows.find((row) => row.includes('Seen already'));
    expect(unread).toContain('notification-unread');
    expect(unread).toContain('notification-dot');
    expect(unread).toContain('Unread: ');
    expect(read).not.toContain('notification-unread');
    expect(read).not.toContain('notification-dot');
    expect(read).not.toContain('Unread: ');
    expect(page).toContain('1 unread');
  });

  it('shows how long ago it happened, with the exact time as a tooltip', async () => {
    const itemId = await addItem(finder.id);
    await pool.query("INSERT INTO notifications (user_id, item_id, type, message, created_at) VALUES (?, ?, 'match', 'Just made', NOW()), (?, ?, 'match', 'Hours old', NOW() - INTERVAL 5 HOUR), (?, ?, 'match', 'Days old', NOW() - INTERVAL 3 DAY), (?, ?, 'match', 'Very old', '2026-01-09 10:00:00')",
      [finder.id, itemId, finder.id, itemId, finder.id, itemId, finder.id, itemId]);

    const page = (await finder.get('/notifications')).text;
    expect(page).toContain('Just now');
    expect(page).toContain('5 hours ago');
    expect(page).toContain('3 days ago');
    expect(page).toContain('9 Jan 2026');
    expect(page).toMatch(/<time datetime="\d{4}-\d{2}-\d{2}T[^"]+" title="[^"]+">Just now<\/time>/);
  });

  it('shows the empty state with a way forward', async () => {
    const page = (await stranger.get('/notifications')).text;
    expect(page).toContain('all caught up');
    expect(page).toContain('icon-bell');
    expect(page).toContain('href="/items"');
    expect(page).not.toContain('Mark all as read');
  });

  it('splits a long list into pages of 20', async () => {
    const itemId = await addItem(finder.id);
    const rows = Array.from({ length: 25 }, (_, index) => [finder.id, itemId, 'match', `Notification ${String(index).padStart(2, '0')}`]);
    await pool.query('INSERT INTO notifications (user_id, item_id, type, message) VALUES ?', [rows]);

    const first = (await finder.get('/notifications')).text;
    expect(first.match(/class="notification[ "]/g)).toHaveLength(20);
    expect(first).toContain('Page 1 of 2');
    // Newest first: the last one inserted is on top.
    expect(first.indexOf('Notification 24')).toBeLessThan(first.indexOf('Notification 20'));
    const second = (await finder.get('/notifications?page=2')).text;
    expect(second.match(/class="notification[ "]/g)).toHaveLength(5);
    expect((await finder.get('/notifications?page=99')).text).toContain('Go to the first page');
    expect((await finder.get('/notifications?page=abc')).text).toContain('Page 1 of 2');
  });
});
