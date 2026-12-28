const fs = require('fs/promises');
const bcrypt = require('bcrypt');
const sharp = require('sharp');
const request = require('supertest');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { loginAttempts } = require('../../src/config/rate-limit');
const { UPLOAD_DIR } = require('../../src/config/multer');
const claimModel = require('../../src/models/claim.model');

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
  const [firstName, ...rest] = name.split(' ');
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [firstName, rest.join(' ') || 'Tester', email, await bcrypt.hash(PASSWORD, 4), role],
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

  it('cannot approve a claim on an item an admin has hidden, so no contact details are shared', async () => {
    const itemId = await addItem(finder.id);
    const claim = await addClaim(itemId, claimant.id);
    await pool.execute('UPDATE items SET is_hidden = TRUE WHERE id = ?', [itemId]);

    const page = (await finder.get(`/items/${itemId}`)).text;
    expect(page).toContain('An admin has hidden this item');
    expect(page).not.toContain(`/claims/${claim}/approve`);

    await post(finder, `/claims/${claim}/approve`);
    expect((await claimRow(claim)).status).toBe('pending');
    expect((await itemRow(itemId)).status).toBe('open');
    const after = (await finder.get(`/items/${itemId}`)).text;
    expect(after).toContain('can no longer be approved');
    expect(after).not.toContain('mailto:');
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

describe('linking a lost report to a claim', () => {
  const lostItem = (owner, fields = {}) => addItem(owner.id, { type: 'lost', title: 'My lost wallet', ...fields });
  const claimWith = (agent, itemId, lostId) => post(agent, `/items/${itemId}/claims`, { proof: PROOF, lost_item_id: String(lostId) });
  const claimOn = async (itemId, claimantId) => (await pool.execute(
    'SELECT * FROM claims WHERE item_id = ? AND claimant_id = ?', [itemId, claimantId],
  ))[0][0];

  // claim, approve and return, leaving the lost report wherever the rules put it
  async function handOver(found, lost) {
    await claimWith(claimant, found, lost);
    await post(finder, `/claims/${(await claimOn(found, claimant.id)).id}/approve`);
    await post(finder, `/items/${found}/return`);
  }

  it('offers only your own open lost reports on the claim form', async () => {
    const found = await addItem(finder.id);
    const mine = await lostItem(claimant, { title: 'Offered report' });
    await lostItem(claimant, { title: 'Closed report', status: 'returned' });
    await lostItem(rival, { title: 'Rival report' });

    const page = (await claimant.get(`/items/${found}`)).text;

    expect(page).toContain(`<option value="${mine}"`);
    expect(page).toContain('This is the item I reported as lost');
    expect(page).not.toContain('Closed report');
    expect(page).not.toContain('Rival report');
  });

  it('saves the link, and shows it to the claimant', async () => {
    const found = await addItem(finder.id);
    const lost = await lostItem(claimant, { title: 'Linked report' });

    await claimWith(claimant, found, lost);

    expect((await claimOn(found, claimant.id)).lost_item_id).toBe(lost);
    expect((await claimant.get(`/items/${found}`)).text).toContain('Linked to your lost report');
  });

  it('still takes a claim with no link', async () => {
    const found = await addItem(finder.id);

    await claimWith(claimant, found, '');

    expect((await claimOn(found, claimant.id)).lost_item_id).toBeNull();
  });

  it('refuses a link to anything but your own open lost report', async () => {
    const found = await addItem(finder.id);
    const refused = [
      await lostItem(rival),
      await lostItem(claimant, { status: 'returned' }),
      await addItem(claimant.id, { type: 'found' }),
      999999,
      'abc',
    ];

    for (const lostId of refused) {
      await claimWith(claimant, found, lostId);
      expect((await claimant.get(`/items/${found}`)).text).toContain('Choose one of your own open lost reports');
    }
    expect(await claimOn(found, claimant.id)).toBeUndefined();
  });

  it('is enforced by the insert too, if a request skips the controller', async () => {
    const found = await addItem(finder.id);
    const others = await lostItem(rival);

    expect(await claimModel.create(found, claimant.id, PROOF, null, others)).toBe(false);
    expect(await claimOn(found, claimant.id)).toBeUndefined();
  });

  it('closes the lost report when the finder marks the found item returned', async () => {
    const found = await addItem(finder.id);
    const lost = await lostItem(claimant);
    const unrelated = await lostItem(claimant, { title: 'Another report' });

    await handOver(found, lost);

    expect(await itemRow(lost)).toMatchObject({ status: 'returned' });
    expect((await itemRow(lost)).returned_at).not.toBeNull();
    expect((await itemRow(unrelated)).status).toBe('open');
  });

  it('closes it when an admin confirms the handover too', async () => {
    const found = await addItem(finder.id);
    const lost = await lostItem(claimant);
    await claimWith(claimant, found, lost);
    await post(finder, `/claims/${(await claimOn(found, claimant.id)).id}/approve`);
    expect((await itemRow(lost)).status).toBe('open');

    await post(admin, `/items/${found}/return`);

    expect((await itemRow(lost)).status).toBe('returned');
  });

  it('leaves the lost report of a rejected claim alone', async () => {
    const found = await addItem(finder.id);
    const lost = await lostItem(rival);
    await claimWith(rival, found, lost);
    await post(finder, `/claims/${(await claimOn(found, rival.id)).id}/reject`);
    expect((await itemRow(lost)).status).toBe('open');

    await handOver(found, await lostItem(claimant));

    expect((await itemRow(found)).status).toBe('returned');
    expect((await itemRow(lost)).status).toBe('open');
  });
});

describe('"I got it back"', () => {
  const lostItem = (fields = {}) => addItem(claimant.id, { type: 'lost', title: 'Recovered keys', ...fields });
  const gotBack = (agent, id) => post(agent, `/items/${id}/got-back`);

  it('closes your own open lost report, after a confirm step', async () => {
    const id = await lostItem();
    const page = (await claimant.get(`/items/${id}`)).text;
    expect(page).toMatch(/<summary>I got it back<\/summary>[\s\S]*Yes, I got it back/);

    const res = await gotBack(claimant, id);

    expect(res.headers.location).toBe(`/items/${id}`);
    expect((await itemRow(id)).status).toBe('returned');
    expect((await itemRow(id)).returned_at).not.toBeNull();
    expect((await claimant.get(`/items/${id}`)).text).not.toContain('I got it back');
  });

  it('is for the owner only, not even an admin', async () => {
    const id = await lostItem();

    expect((await gotBack(stranger, id)).status).toBe(403);
    expect((await gotBack(admin, id)).status).toBe(403);
    expect((await itemRow(id)).status).toBe('open');
  });

  it('does not work on a found item or one that is not open', async () => {
    const found = await addItem(claimant.id, { type: 'found' });
    const claimed = await lostItem({ status: 'claimed' });

    await gotBack(claimant, found);
    await gotBack(claimant, claimed);

    expect((await itemRow(found)).status).toBe('open');
    expect((await itemRow(claimed)).status).toBe('claimed');
    expect((await claimant.get(`/items/${found}`)).text).not.toContain('I got it back');
  });

  it('needs the CSRF token and a login', async () => {
    const id = await lostItem();

    expect((await claimant.post(`/items/${id}/got-back`).type('form').send({})).status).toBe(403);
    expect((await request(app).post(`/items/${id}/got-back`)).status).not.toBe(200);
    expect((await itemRow(id)).status).toBe('open');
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

// ---------- proof photo ----------
const uploads = () => fs.readdir(UPLOAD_DIR).catch(() => []);
const picture = () => sharp({ create: { width: 8, height: 4, channels: 3, background: '#2440a8' } });

// Posts the claim form as multipart, with an optional file.
function claimWithPhoto(agent, itemId, file, fields = {}) {
  const req = agent.post(`/items/${itemId}/claims`)
    .field('_csrf', agent.token)
    .field('proof', fields.proof ?? PROOF);
  if (file) req.attach('photo', file.buffer, file.name);
  return req;
}
const photoOf = async (claimId) => (await claimRow(claimId)).proof_photo_path;

describe('claim proof photo', () => {
  let PNG;
  let JPEG;

  beforeAll(async () => {
    PNG = await picture().png().toBuffer();
    JPEG = await picture().jpeg().toBuffer();
    await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  });
  beforeEach(() => fs.rm(UPLOAD_DIR, { recursive: true, force: true }));

  it('stores a PNG or JPEG under a server-made name', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'my receipt.png' });
    await claimWithPhoto(rival, itemId, { buffer: JPEG, name: '../../evil.jpg' });
    const [first, second] = await claimsOf(itemId);
    expect(first.proof_photo_path).toMatch(/^[0-9a-f]{32}\.webp$/);
    expect(second.proof_photo_path).toMatch(/^[0-9a-f]{32}\.webp$/);
    expect((await uploads()).sort()).toEqual([first.proof_photo_path, second.proof_photo_path].sort());
  });

  it('works without a photo', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, null);
    const [claim] = await claimsOf(itemId);
    expect(claim.proof_photo_path).toBeNull();
    expect(await uploads()).toEqual([]);
  });

  it('removes EXIF data, including the GPS position', async () => {
    const itemId = await addItem(finder.id);
    const tagged = await picture().jpeg().withMetadata({ exif: { IFD0: { ImageDescription: 'GPS-SECRET-51N' } } }).toBuffer();
    expect(tagged.includes('GPS-SECRET-51N')).toBe(true);
    await claimWithPhoto(claimant, itemId, { buffer: tagged, name: 'tagged.jpg' });
    const saved = await fs.readFile(`${UPLOAD_DIR}/${await photoOf((await claimsOf(itemId))[0].id)}`);
    expect(saved.includes('GPS-SECRET-51N')).toBe(false);
    expect((await sharp(saved).metadata()).exif).toBeUndefined();
  });

  it('refuses a small file with huge dimensions, and says why', async () => {
    const itemId = await addItem(finder.id);
    const bomb = await sharp({ create: { width: 10_001, height: 8, channels: 3, background: '#2440a8' } }).png().toBuffer();
    await claimWithPhoto(claimant, itemId, { buffer: bomb, name: 'bomb.png' });
    expect((await claimant.get(`/items/${itemId}`)).text).toContain('The photo is too large');
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  it('deletes the saved proof photo when the database insert fails', async () => {
    const itemId = await addItem(finder.id);
    const insert = jest.spyOn(claimModel, 'create').mockRejectedValueOnce(new Error('database down'));
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'a.png' });
    expect(res.status).toBe(500);
    expect(insert.mock.calls[0][3]).toMatch(/\.webp$/); // it had been saved
    expect(await uploads()).toEqual([]);
    insert.mockRestore();
    quiet.mockRestore();
  });

  it('refuses a text file with an image name, and creates no claim', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, { buffer: Buffer.from('<script>alert(1)</script>'), name: 'x.png' });
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  it('refuses a photo over 2 MB, and creates no claim', async () => {
    const itemId = await addItem(finder.id);
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 1)]);
    await claimWithPhoto(claimant, itemId, { buffer: big, name: 'big.png' });
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  it('keeps the proof text but leaves no file when the proof is too short', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'a.png' }, { proof: 'short' });
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  it('leaves no file behind for a duplicate claim, an own item or a closed item', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'a.png' });
    expect(await uploads()).toHaveLength(1);
    await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'b.png' });
    await claimWithPhoto(finder, itemId, { buffer: PNG, name: 'c.png' });
    const closed = await addItem(finder.id, { status: 'claimed' });
    await claimWithPhoto(rival, closed, { buffer: PNG, name: 'd.png' });
    expect(await uploads()).toHaveLength(1);
  });

  it('refuses a claim without a CSRF token, and leaves no file', async () => {
    const itemId = await addItem(finder.id);
    const res = await claimant.post(`/items/${itemId}/claims`).field('proof', PROOF)
      .attach('photo', PNG, 'a.png');
    expect(res.status).toBe(403);
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  it('deletes the photos of an item\'s claims when the item is deleted', async () => {
    const itemId = await addItem(finder.id);
    await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'a.png' });
    await claimWithPhoto(rival, itemId, { buffer: JPEG, name: 'b.jpg' });
    expect(await uploads()).toHaveLength(2);
    await post(finder, `/items/${itemId}/delete`);
    expect(await claimsOf(itemId)).toHaveLength(0);
    expect(await uploads()).toEqual([]);
  });

  describe('who can see the photo', () => {
    let itemId;
    let claimId;
    const photoStatus = async (agent) => (await agent.get(`/claims/${claimId}/photo`)).status;

    beforeEach(async () => {
      itemId = await addItem(finder.id);
      await claimWithPhoto(claimant, itemId, { buffer: PNG, name: 'a.png' });
      claimId = (await claimsOf(itemId))[0].id;
    });

    it('sends it to the claimant, the finder and an admin, with private headers', async () => {
      for (const agent of [claimant, finder, admin]) {
        const res = await agent.get(`/claims/${claimId}/photo`);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toBe('image/webp');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['cache-control']).toContain('private');
      }
    });

    it('answers 404 to another claimant, a stranger and a visitor who is not logged in', async () => {
      await claimItem(rival, itemId);
      expect(await photoStatus(rival)).toBe(404);
      expect(await photoStatus(stranger)).toBe(404);
      expect((await request(app).get(`/claims/${claimId}/photo`)).status).toBe(404);
    });

    it('answers 404 for a bad or unknown id, and for a claim without a photo', async () => {
      const plain = await addClaim(await addItem(finder.id), claimant.id);
      expect((await claimant.get(`/claims/${plain}/photo`)).status).toBe(404);
      expect((await claimant.get('/claims/999999999/photo')).status).toBe(404);
      expect((await claimant.get('/claims/abc/photo')).status).toBe(404);
      expect((await claimant.get('/claims/1%2e%2e/photo')).status).toBe(404);
    });

    it('hides it from the claimant once an admin hides the item, but not from admins', async () => {
      await pool.execute('UPDATE items SET is_hidden = 1 WHERE id = ?', [itemId]);
      expect(await photoStatus(claimant)).toBe(404);
      expect(await photoStatus(finder)).toBe(200);
      expect(await photoStatus(admin)).toBe(200);
    });

    it('is shown on the item page to the claimant, finder and admin only', async () => {
      const tag = `/claims/${claimId}/photo`;
      expect((await claimant.get(`/items/${itemId}`)).text).toContain(tag);
      expect((await finder.get(`/items/${itemId}`)).text).toContain(tag);
      expect((await admin.get(`/items/${itemId}`)).text).toContain(tag);
      expect((await stranger.get(`/items/${itemId}`)).text).not.toContain(tag);
    });

    it('never puts the stored file name in a page', async () => {
      const name = await photoOf(claimId);
      for (const agent of [claimant, finder, admin]) {
        expect((await agent.get(`/items/${itemId}`)).text).not.toContain(name);
      }
    });
  });
});

// ---------- WhatsApp contact ----------
describe('WhatsApp contact after approval', () => {
  const FINDER_PHONE = '+962791234567';
  const CLAIMANT_PHONE = '+442071838750';
  const link = (phone) => `https://wa.me/${phone.slice(1)}`;
  // The message is written out by hand here, so the test does not repeat the app's own code.
  const FINDER_SAYS = 'Hi%2C%20I%27m%20Fiona%20from%20FindIt%2C%20about%20Black%20wallet.';
  const CLAIMANT_SAYS = 'Hi%2C%20I%27m%20Carl%20from%20FindIt%2C%20about%20Black%20wallet.';

  let itemId;
  let claimId;

  beforeEach(async () => {
    // Earlier tests left approved claims for this student, which would show on My items.
    await pool.execute('DELETE FROM claims WHERE claimant_id = ?', [claimant.id]);
    await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [FINDER_PHONE, finder.id]);
    await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [CLAIMANT_PHONE, claimant.id]);
    itemId = await addItem(finder.id);
    claimId = await addClaim(itemId, claimant.id);
    await addClaim(itemId, rival.id);
  });
  afterEach(() => pool.execute('UPDATE users SET phone = NULL WHERE id IN (?, ?)', [finder.id, claimant.id]));

  const pageOf = async (agent) => (await agent.get(`/items/${itemId}`)).text;

  it('shows no number and no link while the claim is pending', async () => {
    for (const agent of [finder, claimant, rival, stranger, admin]) {
      const page = await pageOf(agent);
      expect(page).not.toContain('wa.me');
      expect(page).not.toContain('791234567');
      expect(page).not.toContain('2071838750');
    }
  });

  it('shows the finder the claimant\'s number with a Chat on WhatsApp link', async () => {
    await post(finder, `/claims/${claimId}/approve`);
    const page = await pageOf(finder);
    expect(page).toContain(`href="${link(CLAIMANT_PHONE)}?text=${FINDER_SAYS}"`);
    expect(page).toMatch(/<a class="button button-whatsapp" data-chat-link[^>]*>\s*<svg class="icon icon-whatsapp[^>]*aria-hidden="true"[\s\S]*?<\/svg>\s*Chat on WhatsApp<\/a>/);
    // The language toggle is labelled where people can see it, and as a group for screen readers.
    expect(page).toMatch(/<span class="lang-group" role="group" aria-label="Message language">\s*<span class="lang-label" aria-hidden="true">Message language<\/span>\s*<span class="lang-toggle">/);
    expect(page).toContain('Chat on WhatsApp');
    expect(page).toContain('+44 20 7183 8750');
    expect(page).toContain(claimant.email);
    expect(page).toContain('rel="noopener noreferrer"');
  });

  it('shows the approved claimant the finder\'s number', async () => {
    await post(finder, `/claims/${claimId}/approve`);
    const page = await pageOf(claimant);
    expect(page).toContain(`href="${link(FINDER_PHONE)}?text=${CLAIMANT_SAYS}"`);
    expect(page).toContain(finder.email);
  });

  it('shows the number to nobody else: a rejected claimant, a stranger or an admin', async () => {
    await post(finder, `/claims/${claimId}/approve`);
    for (const agent of [rival, stranger, admin]) {
      const page = await pageOf(agent);
      expect(page).not.toContain('wa.me');
      expect(page).not.toContain('791234567');
      expect(page).not.toContain('2071838750');
    }
  });

  it('shows only the email when the other person has no number', async () => {
    await pool.execute('UPDATE users SET phone = NULL WHERE id = ?', [claimant.id]);
    await post(finder, `/claims/${claimId}/approve`);
    const page = await pageOf(finder);
    expect(page).toContain(claimant.email);
    expect(page).not.toContain('wa.me');
    expect(page).toContain('has not added a WhatsApp number');
  });

  it('shows full names on the item page and claims, but only the first name in the WhatsApp message', async () => {
    await post(finder, `/claims/${claimId}/approve`);
    const finderPage = (await pageOf(finder));
    expect(finderPage).toContain('Carl Claimant');
    expect(await pageOf(claimant)).toContain('Fiona Finder');
    // The message names the person writing by first name only.
    const href = finderPage.match(/href="(https:\/\/wa\.me\/[^"]*)"/)[1];
    expect(decodeURIComponent(href)).toContain("Hi, I'm Fiona from FindIt");
    expect(decodeURIComponent(href)).not.toContain('Finder');
  });

  it('lists the finder\'s number under Items I claimed once approved', async () => {
    expect((await claimant.get('/items/mine')).text).not.toContain('wa.me');
    await post(finder, `/claims/${claimId}/approve`);
    const page = (await claimant.get('/items/mine')).text;
    expect(page).toContain(`href="${link(FINDER_PHONE)}?text=${CLAIMANT_SAYS}"`);
  });

  it('encodes a name or item title that has special characters, so it cannot change the link', async () => {
    const trickyItem = await addItem(finder.id, { title: 'Keys & wallet #1 "x" <b>' });
    const trickyClaim = await addClaim(trickyItem, claimant.id);
    await post(finder, `/claims/${trickyClaim}/approve`);
    const page = (await finder.get(`/items/${trickyItem}`)).text;
    const href = page.match(/href="(https:\/\/wa\.me\/[^"]*)"/)[1];

    expect(href).toBe(`${link(CLAIMANT_PHONE)}?text=Hi%2C%20I%27m%20Fiona%20from%20FindIt%2C%20about%20`
      + 'Keys%20%26%20wallet%20%231%20%22x%22%20%3Cb%3E.');
    // Exactly one query parameter, and no raw markup from the title in the address.
    expect(href.split('?')).toHaveLength(2);
    expect(href).not.toMatch(/[&<>"#\s]/);
  });
});

// ---------- WhatsApp message language ----------
describe('WhatsApp message language', () => {
  const FINDER_PHONE = '+962791234567';
  const CLAIMANT_PHONE = '+442071838750';
  const waLink = (phone, text) => `https://wa.me/${phone.slice(1)}?text=${text}`;
  // Written out by hand: Fiona is the finder and writes to the claimant, Carl the other way.
  const EN = (first, title) => `Hi%2C%20I%27m%20${first}%20from%20FindIt%2C%20about%20${title}.`;
  const AR = (first, title) => `%D9%85%D8%B1%D8%AD%D8%A8%D8%A7%D8%8C%20%D8%A3%D9%86%D8%A7%20${first}%20%D9%85%D9%86%20FindIt%D8%8C%20%D8%A8%D8%AE%D8%B5%D9%88%D8%B5%20${title}.`;

  async function approvedItem(title) {
    await pool.execute('DELETE FROM claims WHERE claimant_id = ?', [claimant.id]);
    await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [FINDER_PHONE, finder.id]);
    await pool.execute('UPDATE users SET phone = ? WHERE id = ?', [CLAIMANT_PHONE, claimant.id]);
    const itemId = await addItem(finder.id, { title });
    const claimId = await addClaim(itemId, claimant.id);
    await post(finder, `/claims/${claimId}/approve`);
    return itemId;
  }
  afterAll(() => pool.execute('UPDATE users SET phone = NULL WHERE id IN (?, ?)', [finder.id, claimant.id]));

  it('shows English first, with both language links, to the finder', async () => {
    const itemId = await approvedItem('Black wallet');
    const page = (await finder.get(`/items/${itemId}`)).text;
    const en = waLink(CLAIMANT_PHONE, EN('Fiona', 'Black%20wallet'));
    const ar = waLink(CLAIMANT_PHONE, AR('Fiona', 'Black%20wallet'));

    // The main button is English, and so is the language marked as chosen.
    expect(page).toMatch(new RegExp(`data-chat-link href="${en.replace(/[?.]/g, '\\$&')}"`));
    expect(page).toMatch(new RegExp(`href="${en.replace(/[?.]/g, '\\$&')}" data-chat-lang="en" lang="en" aria-current="true"`));
    expect(page).toMatch(new RegExp(`href="${ar.replace(/[?.]/g, '\\$&')}" data-chat-lang="ar" lang="ar" dir="rtl"`));
    expect(page).toContain('>English</a>');
    expect(page).toContain('>عربي</a>');
    expect(page).toContain('Chat on WhatsApp');
    // Arabic is not the chosen one until the toggle is used.
    expect(page).not.toMatch(/data-chat-lang="ar"[^>]*aria-current/);
  });

  it('works for the approved claimant too, with their own first name', async () => {
    const itemId = await approvedItem('Black wallet');
    const page = (await claimant.get(`/items/${itemId}`)).text;
    expect(page).toContain(waLink(FINDER_PHONE, EN('Carl', 'Black%20wallet')));
    expect(page).toContain(waLink(FINDER_PHONE, AR('Carl', 'Black%20wallet')));
    // First names only, never the surname, in any of the chat links.
    const hrefs = [...page.matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)].map((match) => decodeURIComponent(match[1]));
    expect(hrefs).toHaveLength(3);
    hrefs.forEach((href) => expect(href).not.toContain('Claimant'));
  });

  it('keeps the item title as typed, in Arabic or with special characters, in both languages', async () => {
    const arabicId = await approvedItem('محفظة سوداء');
    const arabicPage = (await finder.get(`/items/${arabicId}`)).text;
    const arabicTitle = '%D9%85%D8%AD%D9%81%D8%B8%D8%A9%20%D8%B3%D9%88%D8%AF%D8%A7%D8%A1';
    expect(arabicPage).toContain(waLink(CLAIMANT_PHONE, EN('Fiona', arabicTitle)));
    expect(arabicPage).toContain(waLink(CLAIMANT_PHONE, AR('Fiona', arabicTitle)));

    const trickyId = await approvedItem('Keys & wallet #1');
    const trickyPage = (await finder.get(`/items/${trickyId}`)).text;
    const hrefs = [...trickyPage.matchAll(/href="(https:\/\/wa\.me\/[^"]*)"/g)].map((match) => match[1]);
    expect(hrefs).toHaveLength(3);
    expect(hrefs).toContain(waLink(CLAIMANT_PHONE, EN('Fiona', 'Keys%20%26%20wallet%20%231')));
    expect(hrefs).toContain(waLink(CLAIMANT_PHONE, AR('Fiona', 'Keys%20%26%20wallet%20%231')));
    hrefs.forEach((href) => expect(href.split('?')).toHaveLength(2));
  });

  it('loads the toggle script on the item page and on My items', async () => {
    const itemId = await approvedItem('Black wallet');
    expect((await finder.get(`/items/${itemId}`)).text).toContain('/js/chat-language.js');
    const mine = (await claimant.get('/items/mine')).text;
    expect(mine).toContain('/js/chat-language.js');
    expect(mine).toContain(waLink(FINDER_PHONE, AR('Carl', 'Black%20wallet')));
    expect(mine).toContain('data-chat-lang="en"');
    expect((await request(app).get('/js/chat-language.js')).status).toBe(200);
  });

  it('shows no chat links at all before approval, or when there is no number', async () => {
    const itemId = await addItem(finder.id, { title: 'Pending one' });
    await addClaim(itemId, claimant.id);
    for (const agent of [finder, claimant, stranger, admin]) {
      const page = (await agent.get(`/items/${itemId}`)).text;
      expect(page).not.toContain('data-chat');
      expect(page).not.toContain('wa.me');
    }
    await pool.execute('UPDATE users SET phone = NULL WHERE id = ?', [claimant.id]);
    const approved = await addItem(finder.id, { title: 'No number' });
    const claimId = await addClaim(approved, claimant.id);
    await post(finder, `/claims/${claimId}/approve`);
    expect((await finder.get(`/items/${approved}`)).text).not.toContain('data-chat');
  });
});
