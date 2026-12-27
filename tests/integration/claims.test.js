const bcrypt = require('bcrypt');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { loginAttempts } = require('../../src/config/rate-limit');

const PASSWORD = 'password123';
const PROOF = 'It has a sticker of a red fox on the back.';
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

let finder;
let claimant;
let rival;
let stranger;
let admin;
const ids = {};

async function signIn(name, role = 'student') {
  const email = `${name}@claims.test`;
  const [result] = await pool.execute(
    'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
    [name, email, await bcrypt.hash(PASSWORD, 4), role],
  );
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email, password: PASSWORD });
  agent.token = tokenIn(await agent.get('/items/new'));
  agent.id = result.insertId;
  agent.email = email;
  return agent;
}

const DEFAULTS = {
  type: 'found',
  title: 'Black wallet',
  category: 'Bags',
  color: 'Black',
  campus: 'Main Campus',
  building: 'Building H',
  spot: 'Corridor',
  room: null,
  event_date: '2026-10-05',
  description: 'Found near the desks.',
};

async function addItem(userId, fields = {}) {
  const item = { ...DEFAULTS, ...fields };
  const [result] = await pool.execute(
    `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, room,
       event_date, description, status, is_hidden)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [userId, item.type, item.title, item.category, item.color, item.campus, item.building,
      item.spot, item.room, item.event_date, item.description, item.status || 'open',
      item.is_hidden || 0],
  );
  return result.insertId;
}

async function addClaim(itemId, claimantId, status = 'pending') {
  const [result] = await pool.execute(
    'INSERT INTO claims (item_id, claimant_id, proof, status) VALUES (?, ?, ?, ?)',
    [itemId, claimantId, `Proof of user ${claimantId}`, status],
  );
  return result.insertId;
}

const post = (agent, url, fields = {}) => agent.post(url).type('form').send({ _csrf: agent.token, ...fields });
const claimItem = (agent, itemId, proof = PROOF) => post(agent, `/items/${itemId}/claims`, { proof });
const itemRow = async (id) => (await pool.execute('SELECT * FROM items WHERE id = ?', [id]))[0][0];
const claimRow = async (id) => (await pool.execute('SELECT * FROM claims WHERE id = ?', [id]))[0][0];
const claimsOf = async (itemId) => (await pool.execute('SELECT * FROM claims WHERE item_id = ? ORDER BY id', [itemId]))[0];

async function cleanUp() {
  await pool.execute("DELETE FROM users WHERE email LIKE '%@claims.test'");
}

beforeAll(async () => {
  await cleanUp();
  finder = await signIn('Fiona Finder');
  claimant = await signIn('Carl Claimant');
  rival = await signIn('Rita Rival');
  stranger = await signIn('Sam Stranger');
  admin = await signIn('Ada Admin', 'admin');
});

afterAll(async () => {
  await cleanUp();
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
  loginAttempts.resetAll?.();
});

describe('POST /items/:id/claims', () => {
  it('creates a pending claim and tells the claimant', async () => {
    const itemId = await addItem(finder.id);
    const res = await claimItem(claimant, itemId);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/items/${itemId}`);
    const [claim] = await claimsOf(itemId);
    expect(claim).toMatchObject({ claimant_id: claimant.id, proof: PROOF, status: 'pending' });
    expect(claim.decided_at).toBeNull();
  });

  it('rejects a missing or too short proof', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId, '');
    await claimItem(claimant, itemId, 'short');
    await claimItem(claimant, itemId, 'x'.repeat(1001));
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('rejects a proof sent twice as an array', async () => {
    const itemId = await addItem(finder.id);
    await claimant.post(`/items/${itemId}/claims`).type('form')
      .send(`_csrf=${claimant.token}&proof=${'a'.repeat(20)}&proof=${'b'.repeat(20)}`);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('does not let you claim your own item', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(finder, itemId);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('does not allow a claim on a lost item', async () => {
    const itemId = await addItem(finder.id, { type: 'lost' });
    await claimItem(claimant, itemId);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it.each(['claimed', 'returned'])('does not allow a claim on a %s item', async (status) => {
    const itemId = await addItem(finder.id, { status });
    await claimItem(claimant, itemId);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('answers 404 for a hidden item and creates nothing', async () => {
    const itemId = await addItem(finder.id, { is_hidden: 1 });
    const res = await claimItem(claimant, itemId);
    expect(res.status).toBe(404);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('answers 404 for an item that does not exist or a bad id', async () => {
    expect((await claimItem(claimant, 999999999)).status).toBe(404);
    expect((await claimItem(claimant, 'abc')).status).toBe(404);
  });

  it('allows one claim per student on an item', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId);
    const second = await claimItem(claimant, itemId, 'A different proof text.');
    expect(second.status).toBe(302);
    const claims = await claimsOf(itemId);
    expect(claims).toHaveLength(1);
    expect(claims[0].proof).toBe(PROOF);
  });

  it('lets several students claim the same item', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId);
    await claimItem(rival, itemId);
    expect(await claimsOf(itemId)).toHaveLength(2);
  });

  it('answers 403 without a CSRF token', async () => {
    const itemId = await addItem(finder.id);
    const res = await claimant.post(`/items/${itemId}/claims`).type('form').send({ proof: PROOF });
    expect(res.status).toBe(403);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });

  it('sends visitors who are not logged in to the login page', async () => {
    const itemId = await addItem(finder.id);
    const res = await request(app).post(`/items/${itemId}/claims`).type('form').send({ proof: PROOF });
    expect(res.status).toBe(302);
    expect(res.headers.location).toMatch(/^\/login/);
    expect(await claimsOf(itemId)).toHaveLength(0);
  });
});

describe('approving and rejecting', () => {
  it('approves a claim, rejects the others and claims the item, together', async () => {
    const itemId = await addItem(finder.id);
    const winning = await addClaim(itemId, claimant.id);
    const losing = await addClaim(itemId, rival.id);

    const res = await post(finder, `/claims/${winning}/approve`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe(`/items/${itemId}`);

    expect(await claimRow(winning)).toMatchObject({ status: 'approved' });
    expect((await claimRow(winning)).decided_at).not.toBeNull();
    expect(await claimRow(losing)).toMatchObject({ status: 'rejected' });
    expect((await claimRow(losing)).decided_at).not.toBeNull();
    expect((await itemRow(itemId)).status).toBe('claimed');
  });

  it('does not touch claims on other items', async () => {
    const itemId = await addItem(finder.id);
    const otherItem = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    const unrelated = await addClaim(otherItem, claimant.id);
    await post(finder, `/claims/${claim}/approve`);
    expect((await claimRow(unrelated)).status).toBe('pending');
    expect((await itemRow(otherItem)).status).toBe('open');
  });

  it('rejects one claim and leaves the item open for the others', async () => {
    const itemId = await addItem(finder.id);
    const first = await addClaim(itemId, claimant.id);
    const second = await addClaim(itemId, rival.id);
    await post(finder, `/claims/${first}/reject`);
    expect(await claimRow(first)).toMatchObject({ status: 'rejected' });
    expect((await claimRow(first)).decided_at).not.toBeNull();
    expect((await claimRow(second)).status).toBe('pending');
    expect((await itemRow(itemId)).status).toBe('open');
  });

  it.each(['approve', 'reject'])('answers 403 when the claimant tries to %s their own claim', async (action) => {
    const itemId = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    const res = await post(claimant, `/claims/${claim}/${action}`);
    expect(res.status).toBe(403);
    expect((await claimRow(claim)).status).toBe('pending');
    expect((await itemRow(itemId)).status).toBe('open');
  });

  it.each(['approve', 'reject'])('answers 403 when a stranger or an admin tries to %s', async (action) => {
    const itemId = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    expect((await post(stranger, `/claims/${claim}/${action}`)).status).toBe(403);
    expect((await post(admin, `/claims/${claim}/${action}`)).status).toBe(403);
    expect((await claimRow(claim)).status).toBe('pending');
  });

  it('answers 404 for a claim that does not exist', async () => {
    expect((await post(finder, '/claims/999999999/approve')).status).toBe(404);
    expect((await post(finder, '/claims/abc/reject')).status).toBe(404);
  });

  it('answers 403 without a CSRF token', async () => {
    const itemId = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    const res = await finder.post(`/claims/${claim}/approve`).type('form').send({});
    expect(res.status).toBe(403);
    expect((await claimRow(claim)).status).toBe('pending');
  });

  it('cannot approve or reject a claim that was already decided', async () => {
    const itemId = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    await post(finder, `/claims/${claim}/approve`);
    await post(finder, `/claims/${claim}/reject`);
    await post(finder, `/claims/${claim}/approve`);
    expect((await claimRow(claim)).status).toBe('approved');
    expect((await itemRow(itemId)).status).toBe('claimed');
  });

  it('cannot approve a second claim once the item is claimed', async () => {
    const itemId = await addItem(finder.id);
    const first = await addClaim(itemId, claimant.id);
    await post(finder, `/claims/${first}/approve`);
    // A late claim cannot be made through the form, so it is inserted directly.
    const late = await addClaim(itemId, rival.id);
    await post(finder, `/claims/${late}/approve`);
    expect((await claimRow(late)).status).toBe('pending');
    expect((await claimRow(first)).status).toBe('approved');
  });

  it('cannot approve or reject when the item is no longer open', async () => {
    const itemId = await addItem(finder.id, { status: 'returned' });
    const claim = await addClaim(itemId, claimant.id);
    await post(finder, `/claims/${claim}/approve`);
    await post(finder, `/claims/${claim}/reject`);
    expect((await claimRow(claim)).status).toBe('pending');
    expect((await itemRow(itemId)).status).toBe('returned');
  });

  it('lets only one of two simultaneous approvals win', async () => {
    const itemId = await addItem(finder.id);
    const first = await addClaim(itemId, claimant.id);
    const second = await addClaim(itemId, rival.id);
    await Promise.all([
      post(finder, `/claims/${first}/approve`),
      post(finder, `/claims/${second}/approve`),
    ]);
    const statuses = (await claimsOf(itemId)).map((claim) => claim.status).sort();
    expect(statuses).toEqual(['approved', 'rejected']);
    expect((await itemRow(itemId)).status).toBe('claimed');
  });
});

describe('POST /items/:id/return', () => {
  it('lets the finder mark a claimed item as returned', async () => {
    const itemId = await addItem(finder.id, { status: 'claimed' });
    const res = await post(finder, `/items/${itemId}/return`);
    expect(res.status).toBe(302);
    expect((await itemRow(itemId)).status).toBe('returned');
  });

  it('lets an admin mark a claimed item as returned', async () => {
    const itemId = await addItem(finder.id, { status: 'claimed' });
    await post(admin, `/items/${itemId}/return`);
    expect((await itemRow(itemId)).status).toBe('returned');
  });

  it('answers 403 for the claimant and for strangers', async () => {
    const itemId = await addItem(finder.id, { status: 'claimed' });
    await addClaim(itemId, claimant.id, 'approved');
    expect((await post(claimant, `/items/${itemId}/return`)).status).toBe(403);
    expect((await post(stranger, `/items/${itemId}/return`)).status).toBe(403);
    expect((await itemRow(itemId)).status).toBe('claimed');
  });

  it('cannot skip from open to returned', async () => {
    const itemId = await addItem(finder.id);
    await post(finder, `/items/${itemId}/return`);
    expect((await itemRow(itemId)).status).toBe('open');
  });

  it('cannot move a returned item to another status', async () => {
    const itemId = await addItem(finder.id, { status: 'returned' });
    await post(finder, `/items/${itemId}/return`);
    expect((await itemRow(itemId)).status).toBe('returned');
    const claim = await addClaim(itemId, claimant.id);
    await post(finder, `/claims/${claim}/approve`);
    expect((await itemRow(itemId)).status).toBe('returned');
  });

  it('answers 403 without a CSRF token', async () => {
    const itemId = await addItem(finder.id, { status: 'claimed' });
    const res = await finder.post(`/items/${itemId}/return`).type('form').send({});
    expect(res.status).toBe(403);
    expect((await itemRow(itemId)).status).toBe('claimed');
  });
});

describe('what each person sees on the item page', () => {
  const XSS = '<script>alert("proof")</script>';

  async function approvedItem() {
    const itemId = await addItem(finder.id, { title: 'Wallet with proof' });
    const approved = await addClaim(itemId, claimant.id);
    await pool.execute('UPDATE claims SET proof = ? WHERE id = ?', [XSS, approved]);
    await addClaim(itemId, rival.id);
    await post(finder, `/claims/${approved}/approve`);
    return itemId;
  }

  it('shows proof to the finder, the claimant and an admin, but not to a stranger', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId);
    const proofSeenBy = async (agent) => (await agent.get(`/items/${itemId}`)).text.includes(PROOF);
    expect(await proofSeenBy(finder)).toBe(true);
    expect(await proofSeenBy(claimant)).toBe(true);
    expect(await proofSeenBy(admin)).toBe(true);
    expect(await proofSeenBy(stranger)).toBe(false);
    expect(await proofSeenBy(rival)).toBe(false);
  });

  it('does not show one claimant the proof of another', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId, 'Claimant secret detail about the item.');
    await claimItem(rival, itemId, 'Rival secret detail about the item.');
    const page = (await rival.get(`/items/${itemId}`)).text;
    expect(page).toContain('Rival secret detail');
    expect(page).not.toContain('Claimant secret detail');
  });

  it('escapes the proof', async () => {
    const itemId = await approvedItem();
    const page = (await finder.get(`/items/${itemId}`)).text;
    expect(page).not.toContain(XSS);
    expect(page).toContain('&lt;script&gt;');
  });

  it('shows no email while a claim is pending', async () => {
    const itemId = await addItem(finder.id);
    await claimItem(claimant, itemId);
    for (const agent of [finder, claimant, stranger, admin]) {
      const page = (await agent.get(`/items/${itemId}`)).text;
      expect(page).not.toContain(finder.email);
      expect(page).not.toContain(claimant.email);
    }
  });

  it('shows emails after approval to the finder and the approved claimant only', async () => {
    const itemId = await approvedItem();
    const finderPage = (await finder.get(`/items/${itemId}`)).text;
    expect(finderPage).toContain(claimant.email);
    const claimantPage = (await claimant.get(`/items/${itemId}`)).text;
    expect(claimantPage).toContain(finder.email);
    const other = [rival, stranger, admin];
    for (const agent of other) {
      const page = (await agent.get(`/items/${itemId}`)).text;
      expect(page).not.toContain(finder.email);
      expect(page).not.toContain(claimant.email);
    }
  });

  it('shows a rejected claimant their status but no email', async () => {
    const itemId = await approvedItem();
    const page = (await rival.get(`/items/${itemId}`)).text;
    expect(page).toContain('did not accept');
    expect(page).not.toContain(finder.email);
  });

  it('offers the claim form to others, but not to the finder or after a claim', async () => {
    const itemId = await addItem(finder.id);
    expect((await stranger.get(`/items/${itemId}`)).text).toContain('Proof of ownership');
    expect((await finder.get(`/items/${itemId}`)).text).not.toContain('Proof of ownership');
    await claimItem(claimant, itemId);
    expect((await claimant.get(`/items/${itemId}`)).text).not.toContain('Proof of ownership');
  });

  it('offers no claim form on a lost item or once the item is claimed', async () => {
    const lostId = await addItem(finder.id, { type: 'lost' });
    expect((await stranger.get(`/items/${lostId}`)).text).not.toContain('Proof of ownership');
    const claimedId = await addItem(finder.id, { status: 'claimed' });
    expect((await stranger.get(`/items/${claimedId}`)).text).not.toContain('Proof of ownership');
  });

  it('lists the claims a student made on My items', async () => {
    const itemId = await addItem(finder.id, { title: 'Wallet on my claims list' });
    await claimItem(claimant, itemId);
    const page = (await claimant.get('/items/mine')).text;
    expect(page).toContain('Items I claimed');
    expect(page).toContain('Wallet on my claims list');
    expect((await stranger.get('/items/mine')).text).not.toContain('Wallet on my claims list');
  });
});

describe('suggested matches', () => {
  const lostKey = { type: 'lost', title: 'Lost Kia key', category: 'Keys', color: 'Black' };
  const foundKey = { type: 'found', title: 'Found Kia key', category: 'Keys', color: 'Black' };

  it('shows the owner of an open item the matching items of others', async () => {
    const lostId = await addItem(claimant.id, lostKey);
    await addItem(finder.id, foundKey);
    const page = (await claimant.get(`/items/${lostId}`)).text;
    expect(page).toContain('Suggested matches');
    expect(page).toContain('Found Kia key');
    expect(page).toContain('95% match');
  });

  it('works from the found item too', async () => {
    await addItem(claimant.id, { ...lostKey, title: 'Another lost key' });
    const foundId = await addItem(finder.id, { ...foundKey, title: 'Another found key' });
    expect((await finder.get(`/items/${foundId}`)).text).toContain('Another lost key');
  });

  it('does not show matches to anyone but the owner', async () => {
    const lostId = await addItem(claimant.id, { ...lostKey, title: 'Private lost key' });
    await addItem(finder.id, { ...foundKey, title: 'Private found key' });
    expect((await stranger.get(`/items/${lostId}`)).text).not.toContain('Suggested matches');
    expect((await admin.get(`/items/${lostId}`)).text).not.toContain('Suggested matches');
  });

  it('leaves out hidden items, claimed items and items of the same student', async () => {
    const lostId = await addItem(claimant.id, { ...lostKey, title: 'Filtered lost key' });
    await addItem(finder.id, { ...foundKey, title: 'Hidden key', is_hidden: 1 });
    await addItem(finder.id, { ...foundKey, title: 'Claimed key', status: 'claimed' });
    await addItem(claimant.id, { ...foundKey, title: 'My own found key' });
    const page = (await claimant.get(`/items/${lostId}`)).text;
    expect(page).not.toContain('Hidden key');
    expect(page).not.toContain('Claimed key');
    expect(page).not.toContain('My own found key');
  });

  it('shows no matches once the item is no longer open', async () => {
    const lostId = await addItem(claimant.id, { ...lostKey, title: 'Done lost key', status: 'returned' });
    await addItem(finder.id, { ...foundKey, title: 'Done found key' });
    expect((await claimant.get(`/items/${lostId}`)).text).not.toContain('Suggested matches');
  });

  it('shows nothing when no item scores 60 or more', async () => {
    const lostId = await addItem(claimant.id, {
      ...lostKey, title: 'Weak lost item', category: 'Clothing', color: 'Pink', building: 'Building A', event_date: '2026-03-01',
    });
    expect((await claimant.get(`/items/${lostId}`)).text).not.toContain('Suggested matches');
  });
});
