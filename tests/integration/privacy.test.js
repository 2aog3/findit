const fs = require('fs/promises');
const path = require('path');
const request = require('supertest');
const sharp = require('sharp');
const app = require('../../src/app');
const env = require('../../src/config/env');
const pool = require('../../src/config/db');
const { UPLOAD_DIR } = require('../../src/config/multer');
const { cleanPhoto, savePhoto } = require('../../src/services/photo.service');
const { deleteAccount } = require('../../src/services/account.service');
const { sessionStore } = require('../../src/config/session');

const DOMAIN = '@privacy.test';
const cleanUp = () => pool.execute(`DELETE FROM users WHERE email LIKE '%${DOMAIN}'`);

beforeAll(cleanUp);
afterAll(async () => {
  await cleanUp();
  await pool.end();
  await new Promise((resolve) => { sessionStore.close(resolve); });
});

describe('the privacy page, footer and link previews', () => {
  afterEach(() => { env.contactEmail = ''; env.appUrl = ''; });

  it('is public and linked from the footer and the register page', async () => {
    const page = await request(app).get('/privacy');
    expect(page.status).toBe(200);
    expect(page.text).toContain('What we collect');
    expect(page.text).toContain('through the <a href="https://github.com/2aog3/findit"');
    expect((await request(app).get('/register')).text.match(/href="\/privacy"/g).length).toBeGreaterThanOrEqual(2);
    expect((await request(app).get('/login')).text).toContain(`© ${new Date().getFullYear()} FindIt`);
  });

  it('shows the contact address when one is set', async () => {
    env.contactEmail = 'privacy@example.org';
    const page = (await request(app).get('/privacy')).text;
    expect(page).toContain('mailto:privacy@example.org');
    expect(page).not.toContain('GitHub repository');
  });

  it('has a title and a card for shared links; the image needs APP_URL', async () => {
    const plain = (await request(app).get('/login')).text;
    expect(plain).toContain('<title>Log in · FindIt</title>');
    expect(plain).toContain('property="og:title"');
    expect(plain).not.toContain('og:image');

    env.appUrl = 'https://findit.example.org';
    const full = (await request(app).get('/login')).text;
    expect(full).toContain('<meta property="og:image" content="https://findit.example.org/images/share-card.png">');
    expect(full).toContain('<meta name="twitter:card" content="summary_large_image">');
  });

  it('tells people the same password length the server enforces', async () => {
    const page = (await request(app).get('/register')).text;
    expect(page).toContain('at least 10 characters');
    expect(page).toContain('minlength="10"');
  });

  it('says what went wrong on a missing page', async () => {
    const res = await request(app).get('/no-such-page');
    expect(res.status).toBe(404);
    expect(res.text).toContain('<h1>Page not found</h1>');
  });
});

async function addUser(name, role = 'student') {
  const [result] = await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [name, 'Person', `${name.toLowerCase()}${DOMAIN}`, 'x', role],
  );
  return result.insertId;
}

async function photo() {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#2440a8' } }).png().toBuffer();
  return savePhoto(await cleanPhoto(png));
}

async function addItem(userId, photoPath = null, status = 'open') {
  const [result] = await pool.execute(
    `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, event_date, description, photo_path, status)
     VALUES (?, 'found', 'Keys', 'Keys', 'Black', 'Main Campus', 'Building D', 'Classroom', '2026-11-01', 'Found.', ?, ?)`,
    [userId, photoPath, status],
  );
  return result.insertId;
}

const count = async (sql, params) => (await pool.execute(sql, params))[0][0].n;

describe('deleting an account', () => {
  it('counts first, then removes the rows, photos and names, and reopens items they had claimed', async () => {
    const leaver = await addUser('Lina');
    const stays = await addUser('Sami');
    const ownPhoto = await photo();
    const proof = await photo();
    const ownItem = await addItem(leaver, ownPhoto);
    const otherItem = await addItem(stays, null, 'claimed');
    await pool.execute(
      "INSERT INTO claims (item_id, claimant_id, proof, proof_photo_path, status) VALUES (?, ?, 'Mine.', ?, 'approved')",
      [otherItem, leaver, proof],
    );
    await pool.execute(
      "INSERT INTO notifications (user_id, item_id, type, message) VALUES (?, ?, 'new_claim', 'Lina Person claimed your found item \"Keys\".')",
      [stays, otherItem],
    );
    await pool.execute("INSERT INTO security_events (user_id, event, ip) VALUES (?, 'login', '10.0.0.1')", [leaver]);

    const preview = await deleteAccount(`lina${DOMAIN}`);
    expect(preview).toMatchObject({ ok: true, counts: { items: 1, claims: 1 }, files: 2 });
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', [leaver])).toBe(1);

    expect((await deleteAccount(`lina${DOMAIN}`, { confirm: true })).ok).toBe(true);
    expect(await count('SELECT COUNT(*) AS n FROM users WHERE id = ?', [leaver])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM items WHERE id = ?', [ownItem])).toBe(0);
    expect(await count('SELECT COUNT(*) AS n FROM claims WHERE claimant_id = ?', [leaver])).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM security_events WHERE ip = '10.0.0.1'", [])).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND message LIKE '%Lina%'", [stays])).toBe(0);
    const [[item]] = await pool.execute('SELECT status FROM items WHERE id = ?', [otherItem]);
    expect(item.status).toBe('open');
    const left = await fs.readdir(UPLOAD_DIR);
    for (const file of [ownPhoto, proof]) expect(left).not.toContain(path.basename(file));
  });

  it('refuses an admin and an unknown address', async () => {
    await addUser('Ada', 'admin');
    expect((await deleteAccount(`ada${DOMAIN}`, { confirm: true })).ok).toBe(false);
    expect((await deleteAccount(`nobody${DOMAIN}`, { confirm: true })).ok).toBe(false);
  });
});
