const fs = require('fs/promises');
const bcrypt = require('bcrypt');
const request = require('supertest');
const sharp = require('sharp');
const path = require('path');
const app = require('../../src/app');
const pool = require('../../src/config/db');
const { sessionStore } = require('../../src/config/session');
const { loginAttempts } = require('../../src/config/rate-limit');
const { UPLOAD_DIR } = require('../../src/config/multer');
const itemModel = require('../../src/models/item.model');
const { findOrphanPhotos } = require('../../src/services/orphan.service');

const PASSWORD = 'password123';
// Small real images, made before the tests run.
const picture = (width = 4, height = 2) => sharp({
  create: { width, height, channels: 3, background: '#2440a8' },
});
let PNG;
let JPEG;

const FIELDS = {
  type: 'found',
  title: 'Black backpack',
  category: 'Bags',
  color: 'Black',
  campus: 'Main Campus',
  building: 'Building H',
  spot: 'Corridor',
  room: '',
  event_date: '2026-10-05',
  description: 'Left near the desks.',
};

let owner;
let other;
let admin;

// the full-size files; each has a thumbnail beside it, checked on its own below
const allFiles = () => fs.readdir(UPLOAD_DIR).catch(() => []);
const uploads = async () => (await allFiles()).filter((file) => !file.endsWith('.thumb.webp'));
const tokenIn = (res) => res.text.match(/name="_csrf" value="([0-9a-f]+)"/)[1];

async function signIn(name, role = 'student') {
  const email = `${name}@items.test`;
  const [firstName, ...rest] = name.split(' ');
  await pool.execute(
    'INSERT INTO users (first_name, last_name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
    [firstName, rest.join(' ') || 'Tester', email, await bcrypt.hash(PASSWORD, 4), role],
  );
  const agent = request.agent(app);
  const _csrf = tokenIn(await agent.get('/login'));
  await agent.post('/login').type('form').send({ _csrf, email, password: PASSWORD });
  // Logging in starts a new session, so the token is read again.
  agent.token = tokenIn(await agent.get('/items/new'));
  return agent;
}

// Posts the item form. files is a list of [buffer, file name].
function postItem(agent, url = '/items', fields = {}, files = []) {
  const req = agent.post(url);
  const data = { _csrf: agent.token, ...FIELDS, ...fields };
  Object.entries(data).forEach(([name, value]) => req.field(name, value));
  files.forEach(([buffer, filename]) => req.attach('photo', buffer, filename));
  return req;
}

async function createItem(agent, fields, files) {
  const res = await postItem(agent, '/items', fields, files);
  const match = res.headers.location.match(/^\/items\/(\d+)$/);
  return Number(match[1]);
}

async function findItem(id) {
  const [rows] = await pool.execute('SELECT * FROM items WHERE id = ?', [id]);
  return rows[0];
}

async function countItems() {
  const [rows] = await pool.query('SELECT COUNT(*) AS total FROM items');
  return rows[0].total;
}

const setColumn = (id, sql) => pool.execute(`UPDATE items SET ${sql} WHERE id = ?`, [id]);

async function cleanUp() {
  // Deleting the users deletes their items too.
  await pool.execute("DELETE FROM users WHERE email LIKE '%@items.test'");
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
}

beforeAll(async () => {
  PNG = await picture().png().toBuffer();
  JPEG = await picture().jpeg().toBuffer();
  await cleanUp();
  await loginAttempts.resetAll();
  owner = await signIn('owner');
  other = await signIn('other');
  admin = await signIn('boss', 'admin');
});

beforeEach(async () => {
  await pool.execute('DELETE FROM items');
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
});

afterAll(async () => {
  await cleanUp();
  await pool.execute('DELETE FROM sessions');
  await sessionStore.close();
  await pool.end();
});

describe('reporting an item', () => {
  test('saves the item with a photo under a server-chosen name', async () => {
    const id = await createItem(owner, {}, [[PNG, '../../evil.php']]);

    const item = await findItem(id);
    expect(item.photo_path).toMatch(/^[0-9a-f]{32}\.webp$/);
    expect((await allFiles()).sort()).toEqual([item.photo_path.replace('.webp', '.thumb.webp'), item.photo_path].sort());
    expect((await owner.get(`/items/${id}`)).text).toContain('Your found item was reported.');
  });

  test('a photo request does not use up the waiting message', async () => {
    const res = await postItem(owner, '/items', {}, [[PNG, 'a.png']]);
    const url = res.headers.location;

    await owner.get(`${url}/photo`);

    expect((await owner.get(url)).text).toContain('Your found item was reported.');
  });

  test('ignores status, hidden and owner sent by the client', async () => {
    const id = await createItem(owner, { status: 'returned', is_hidden: '1', user_id: '1' });

    const item = await findItem(id);
    expect(item.status).toBe('open');
    expect(item.is_hidden).toBe(0);
    expect((await owner.get('/items/mine')).text).toContain(`/items/${id}`);
  });

  test.each([
    ['a file over 2 MB', () => [[Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]), 'big.png']], '2 MB or smaller'],
    ['a text file renamed to .jpg', () => [[Buffer.from('not an image'), 'fake.jpg']], 'JPEG, PNG or WebP'],
    ['a damaged image', () => [[PNG.subarray(0, 40), 'broken.png']], 'JPEG, PNG or WebP'],
    ['two files', () => [[PNG, 'a.png'], [PNG, 'b.png']], 'Attach one photo'],
  ])('refuses %s, stores nothing and keeps the typed values', async (_, files, message) => {
    const res = await postItem(owner, '/items', {}, files());

    expect(res.headers.location).toBe('/items/new?type=found');
    const page = (await owner.get(res.headers.location)).text;
    expect(page).toContain(message);
    expect(page).toContain('value="Black backpack"');
    expect(await countItems()).toBe(0);
    expect(await uploads()).toEqual([]);
  });

  test('invalid fields store no photo', async () => {
    await postItem(owner, '/items', { title: '' }, [[PNG, 'a.png']]);

    expect(await countItems()).toBe(0);
    expect(await uploads()).toEqual([]);
  });

  test('refuses a small file with huge dimensions, and says why', async () => {
    const bomb = await picture(10_001, 8).png().toBuffer();
    const res = await postItem(owner, '/items', {}, [[bomb, 'bomb.png']]);

    expect((await owner.get(res.headers.location)).text).toContain('The photo is too large');
    expect(await countItems()).toBe(0);
    expect(await uploads()).toEqual([]);
  });

  test('a failed database insert deletes the saved photo and thumbnail', async () => {
    const insert = jest.spyOn(itemModel, 'create').mockRejectedValueOnce(new Error('database down'));
    const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await postItem(owner, '/items', {}, [[PNG, 'a.png']]);

    expect(res.status).toBe(500);
    expect(insert.mock.calls[0][0].photoPath).toMatch(/\.webp$/); // it had been saved
    expect(await allFiles()).toEqual([]);
    insert.mockRestore();
    quiet.mockRestore();
  });

  test('the orphan list names files without a database row, and nothing else', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);
    await fs.writeFile(path.join(UPLOAD_DIR, 'left-over.webp'), 'x');
    await fs.writeFile(path.join(UPLOAD_DIR, '.gitkeep'), '');

    expect(await findOrphanPhotos()).toEqual(['left-over.webp']);
    expect((await allFiles())).toContain((await findItem(id)).photo_path);
  });

  test('refuses an unknown type', async () => {
    expect((await postItem(owner, '/items', { type: 'stolen' })).status).toBe(400);
  });

  test('refuses a missing or wrong CSRF token', async () => {
    const res = await postItem(owner, '/items', { _csrf: 'a'.repeat(64) }, [[PNG, 'a.png']]);

    expect(res.status).toBe(403);
    expect(await countItems()).toBe(0);
    expect(await uploads()).toEqual([]);
  });
});

describe('photo metadata', () => {
  // 0x8825 is the EXIF tag that points to the GPS block.
  const hasGpsTag = (exif) => exif.includes(Buffer.from([0x25, 0x88]))
    || exif.includes(Buffer.from([0x88, 0x25]));

  // A photo as a phone would send it: with a position and a camera name.
  const phonePhoto = (format) => picture(8, 4)
    .withExif({
      IFD0: { Model: 'SecretPhone' },
      IFD3: {
        GPSLatitudeRef: 'N', GPSLatitude: '31/1 46/1 0/1',
        GPSLongitudeRef: 'E', GPSLongitude: '35/1 48/1 0/1',
      },
    })
    .toFormat(format)
    .toBuffer();

  const savedFile = async (id) => fs.readFile(path.join(UPLOAD_DIR, (await findItem(id)).photo_path));

  test.each([['jpeg', 'a.jpg'], ['png', 'a.png'], ['webp', 'a.webp']])(
    'a %s photo with GPS data is saved without it',
    async (format, filename) => {
      const upload = await phonePhoto(format);
      expect(hasGpsTag((await sharp(upload).metadata()).exif)).toBe(true);

      const id = await createItem(owner, {}, [[upload, filename]]);

      const saved = await savedFile(id);
      const metadata = await sharp(saved).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.exif).toBeUndefined();
      expect(metadata.xmp).toBeUndefined();
      expect(saved.includes('SecretPhone')).toBe(false);
    },
  );

  test('a photo replaced while editing is cleaned too', async () => {
    const id = await createItem(owner);

    await postItem(owner, `/items/${id}`, {}, [[await phonePhoto('jpeg'), 'b.jpg']]);

    expect((await sharp(await savedFile(id)).metadata()).exif).toBeUndefined();
  });

  test('a sideways photo stays the right way up', async () => {
    // Orientation 6 means: turn a quarter to the right when showing.
    const sideways = await picture(8, 4).withMetadata({ orientation: 6 }).jpeg().toBuffer();

    const id = await createItem(owner, {}, [[sideways, 'a.jpg']]);

    expect(await sharp(await savedFile(id)).metadata()).toMatchObject({ width: 4, height: 8 });
  });
});

describe('location', () => {
  const JABAL = { campus: 'Jabal Amman Campus', building: 'Beit Al Sabbagh', spot: 'Studio' };

  test('a Jabal Amman item shows its campus and can be filtered', async () => {
    const jabal = await createItem(owner, JABAL);
    const main = await createItem(owner);

    expect((await other.get('/items')).text).toContain('Jabal Amman · Beit Al Sabbagh · Studio');
    expect((await other.get(`/items/${main}`)).text).toContain('Main Campus (Mushaqar)');

    const inJabal = (await other.get('/items?campus=Jabal+Amman+Campus')).text;
    expect(inJabal).toContain(`href="/items/${jabal}"`);
    expect(inJabal).not.toContain(`href="/items/${main}"`);
    const inMain = (await other.get('/items?campus=Main+Campus')).text;
    expect(inMain).toContain(`href="/items/${main}"`);
    expect(inMain).not.toContain(`href="/items/${jabal}"`);
  });

  test('an SI room is saved whole, shown and searchable', async () => {
    const id = await createItem(owner, {
      ...JABAL, building: 'Darat Ibrahim Hashem', spot: 'Cafeteria', room: 'si005',
    });

    expect((await findItem(id)).room).toBe('SI005');
    const page = (await other.get(`/items/${id}`)).text;
    expect(page).toContain('SI · Darat Ibrahim Hashem');
    expect(page).toContain('Cafeteria (Dar Ni&#39;meh)');
    expect((await other.get('/items?room=si005')).text).toContain(`href="/items/${id}"`);
  });

  // What a browser without JavaScript can send: nothing stops a mixed choice.
  test.each([
    [{ ...JABAL, building: 'Building H' }, 'Building H is not on Jabal Amman Campus.'],
    [{ ...JABAL, spot: 'Bus' }, 'Jabal Amman Campus has no &#34;Bus&#34; spot.'],
    [{ ...JABAL, room: 'SI202' }, 'Beit Al Sabbagh has no numbered rooms.'],
  ])('a mixed choice saves nothing: %#', async (fields, message) => {
    const res = await postItem(owner, '/items', fields);

    expect((await owner.get(res.headers.location)).text).toContain(message);
    expect(await countItems()).toBe(0);
  });

  test('both forms group the options by campus, and edit selects only one', async () => {
    const id = await createItem(owner, { ...JABAL, building: 'Other', spot: 'Other' });

    for (const url of ['/items/new', '/items', `/items/${id}/edit`]) {
      const { text } = await owner.get(url);
      expect(text).toContain('<optgroup label="Jabal Amman Campus"');
      expect(text).toContain('/js/location-fields.js');
    }
    const edit = (await owner.get(`/items/${id}/edit`)).text;
    expect(edit.match(/value="Other" selected/g)).toHaveLength(2); // one building and one spot
    expect((await request(app).get('/js/location-fields.js')).status).toBe(200);
  });

  test('moving an item to the other campus updates all three fields', async () => {
    const id = await createItem(owner, { room: 'H204' });

    await postItem(owner, `/items/${id}`, { ...JABAL, room: '' });

    expect(await findItem(id)).toMatchObject({ ...JABAL, room: null });
  });

  test('cards and the item page show building, room and spot', async () => {
    const id = await createItem(owner, { room: 'h204' });

    expect((await findItem(id)).room).toBe('H204');
    expect((await other.get('/items')).text).toContain('Building H · Room H204 · Corridor');
    const page = (await other.get(`/items/${id}`)).text;
    expect(page).toContain('Basic Sciences &amp; Humanities, Auditorium, Mensa by Alee');
  });

  test('no room is stored as NULL, and the cafeteria in H gets its name', async () => {
    const id = await createItem(owner, { spot: 'Cafeteria' });

    expect(await findItem(id)).toMatchObject({ room: null, spot: 'Cafeteria' });
    expect((await other.get('/items')).text).toContain('Building H · Mensa by Alee');
  });

  test('a room that does not fit the building saves nothing', async () => {
    const res = await postItem(owner, '/items', { building: 'Building L', room: 'H204' });

    expect((await owner.get(res.headers.location)).text).toContain('Rooms in Building L start with L.');
    expect(await countItems()).toBe(0);
  });

  test('editing can clear the room', async () => {
    const id = await createItem(owner, { room: 'H204' });

    await postItem(owner, `/items/${id}`, { room: '' });

    expect((await findItem(id)).room).toBeNull();
  });
});

describe('who can see what', () => {
  test.each(['/items', '/items/new', '/items/mine', '/items/1', '/items/1/edit'])(
    '%s needs a login',
    async (url) => {
      expect((await request(app).get(url)).headers.location).toBe('/login');
    },
  );

  test('a photo is not sent to a logged-out visitor', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);

    expect((await request(app).get(`/items/${id}/photo`)).status).toBe(404);
    const res = await other.get(`/items/${id}/photo`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    const thumb = await other.get(`/items/${id}/photo?size=thumb`);
    expect(thumb.status).toBe(200);
    expect(thumb.headers['content-type']).toBe('image/webp');
    expect((await request(app).get(`/items/${id}/photo?size=thumb`)).status).toBe(404);
  });

  test('the detail page shows the name, not the email', async () => {
    const id = await createItem(owner);

    const res = await other.get(`/items/${id}`);

    expect(res.text).toContain('owner');
    expect(res.text).not.toContain('owner@items.test');
    expect(res.text).not.toContain('Edit item');
  });

  test('a hidden item is a 404 for others, but not for its owner or an admin', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);
    await setColumn(id, 'is_hidden = TRUE');

    for (const url of [`/items/${id}`, `/items/${id}/photo`, `/items/${id}/edit`]) {
      expect((await other.get(url)).status).toBe(404);
    }
    expect((await other.get(`/items/${id}/photo?size=thumb`)).status).toBe(404);
    expect((await other.get('/items?status=any')).text).not.toContain(`/items/${id}"`);
    expect((await owner.get(`/items/${id}`)).text).toContain('Hidden by admin');
    expect((await admin.get(`/items/${id}`)).status).toBe(200);
    expect((await admin.get(`/items/${id}/photo`)).status).toBe(200);
  });

  test.each(['999999999', 'abc', '1.5', '-1'])('item %s is a 404', async (id) => {
    expect((await owner.get(`/items/${id}`)).status).toBe(404);
  });

  test('escapes HTML in the title and description', async () => {
    const id = await createItem(owner, { title: '<script>t</script>', description: '<img onerror=x>' });

    for (const url of [`/items/${id}`, '/items', '/']) {
      const { text } = await owner.get(url);
      expect(text).not.toContain('<script>t');
      expect(text).not.toContain('<img onerror');
    }
  });
});

describe('editing and deleting', () => {
  test('the owner can edit, but not change the type', async () => {
    const id = await createItem(owner);

    const res = await postItem(owner, `/items/${id}`, { title: 'Blue bag', type: 'lost' });

    expect(res.headers.location).toBe(`/items/${id}`);
    expect(await findItem(id)).toMatchObject({ title: 'Blue bag', type: 'found' });
  });

  test('a new photo replaces the old file, and it can be removed', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);

    await postItem(owner, `/items/${id}`, {}, [[JPEG, 'b.jpg']]);
    const replaced = (await findItem(id)).photo_path;
    expect(await uploads()).toEqual([replaced]);
    expect(replaced).toMatch(/\.webp$/);

    await postItem(owner, `/items/${id}`, { remove_photo: '1' });
    expect((await findItem(id)).photo_path).toBeNull();
    // the thumbnail goes too
    expect(await allFiles()).toEqual([]);
  });

  test('a rejected edit keeps the old photo', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);
    const before = (await findItem(id)).photo_path;

    await postItem(owner, `/items/${id}`, { title: '' }, [[JPEG, 'b.jpg']]);

    expect((await findItem(id)).photo_path).toBe(before);
    expect(await uploads()).toEqual([before]);
  });

  test('deleting removes the item and its photo', async () => {
    const id = await createItem(owner, {}, [[PNG, 'a.png']]);

    const res = await owner.post(`/items/${id}/delete`).type('form').send({ _csrf: owner.token });

    expect(res.headers.location).toBe('/items/mine');
    expect(await findItem(id)).toBeUndefined();
    expect(await uploads()).toEqual([]);
  });

  test.each([['another student', () => other], ['an admin', () => admin]])(
    '%s cannot edit or delete it',
    async (_, who) => {
      const id = await createItem(owner);
      const agent = who();

      expect((await agent.get(`/items/${id}/edit`)).status).toBe(403);
      expect((await postItem(agent, `/items/${id}`, { title: 'Taken' })).status).toBe(403);
      const res = await agent.post(`/items/${id}/delete`).type('form').send({ _csrf: agent.token });
      expect(res.status).toBe(403);
      expect((await findItem(id)).title).toBe('Black backpack');
    },
  );

  test.each(['claimed', 'returned'])('a %s item cannot be edited or deleted', async (status) => {
    const id = await createItem(owner);
    await setColumn(id, `status = '${status}'`);

    const edit = await postItem(owner, `/items/${id}`, { title: 'Changed' });
    const remove = await owner.post(`/items/${id}/delete`).type('form').send({ _csrf: owner.token });

    expect(edit.headers.location).toBe(`/items/${id}`);
    expect(remove.headers.location).toBe(`/items/${id}`);
    expect((await findItem(id)).title).toBe('Black backpack');
  });

  test('deleting needs the CSRF token', async () => {
    const id = await createItem(owner);

    expect((await owner.post(`/items/${id}/delete`)).status).toBe(403);
    expect(await findItem(id)).toBeDefined();
  });
});

describe('search', () => {
  beforeEach(async () => {
    await createItem(owner, {
      type: 'lost', title: 'Silver keys', category: 'Keys', color: 'Gray',
      building: 'North Student Parking', spot: 'Parking', event_date: '2026-09-01', description: 'Three keys on a ring',
    });
    await createItem(owner, { title: 'Black backpack', description: '100% cotton_bag', room: 'h204' });
  });

  const titles = async (query) => {
    const { text } = await other.get(`/items?${new URLSearchParams(query)}`);
    return ['Silver keys', 'Black backpack'].filter((title) => text.includes(`><bdi>${title}</bdi></a>`));
  };

  test.each([
    [{ q: 'silver' }, ['Silver keys']],
    [{ q: 'ring' }, ['Silver keys']],
    [{ type: 'found' }, ['Black backpack']],
    [{ category: 'Keys' }, ['Silver keys']],
    [{ color: 'Black' }, ['Black backpack']],
    [{ building: 'North Student Parking' }, ['Silver keys']],
    [{ spot: 'Corridor' }, ['Black backpack']],
    [{ room: 'h204' }, ['Black backpack']],
    [{ room: 'H205' }, []],
    [{ from: '2026-10-01' }, ['Black backpack']],
    [{ to: '2026-09-01' }, ['Silver keys']],
    [{ status: 'claimed' }, []],
    [{ q: '%' }, ['Black backpack']],
    [{ q: '_' }, ['Black backpack']],
    [{ q: "' OR '1'='1" }, []],
    [{ type: 'lost', color: 'Black' }, []],
    [{ category: "Keys' --" }, ['Silver keys', 'Black backpack']],
  ])('%j finds %j', async (query, expected) => {
    expect(await titles(query)).toEqual(expected);
  });

  test('shows open items unless another status is chosen', async () => {
    await pool.execute("UPDATE items SET status = 'returned' WHERE title = 'Silver keys'");

    expect(await titles({})).toEqual(['Black backpack']);
    expect(await titles({ status: 'any' })).toEqual(['Silver keys', 'Black backpack']);
  });

  test('pages hold 12 items and keep the filters', async () => {
    for (let i = 0; i < 12; i += 1) await createItem(owner, { title: `Bottle ${i}` });

    const first = (await other.get('/items?type=found')).text;
    const second = (await other.get('/items?type=found&page=2')).text;

    expect(first.match(/class="card"/g)).toHaveLength(12);
    expect(first).toContain('Page 1 of 2');
    expect(first).toMatch(/type=found[^"]*page=2/);
    expect(second.match(/class="card"/g)).toHaveLength(1);
    expect((await other.get('/items?page=999999')).text).toContain('There is no page');
  });
});

describe('dates as dd/mm/yyyy', () => {
  test('the form shows a text field with dd/mm/yyyy, the date picker and no native date input', async () => {
    const page = (await owner.get('/items/new?type=lost')).text;
    expect(page).toMatch(/<input id="event_date" name="event_date" type="text"[^>]*placeholder="dd\/mm\/yyyy"/);
    expect(page).toMatch(/data-date-field[^>]*data-min="2000-01-01"[^>]*data-max="\d{4}-\d{2}-\d{2}"/);
    expect(page).not.toContain('type="date"');
    expect(page).toContain('/vendor/flatpickr.min.js');
    expect(page).toContain('/vendor/flatpickr.min.css');
    expect(page).toContain('/js/date-field.js');
  });

  test('a typed dd/mm/yyyy date is stored as ISO (no JavaScript needed)', async () => {
    const id = await createItem(owner, { event_date: '05/10/2026' });
    const [[row]] = await pool.execute("SELECT DATE_FORMAT(event_date, '%Y-%m-%d') AS day FROM items WHERE id = ?", [id]);
    expect(row.day).toBe('2026-10-05');
  });

  test('other ways of typing it work too, and ISO from the date picker', async () => {
    const day = async (event_date) => {
      const id = await createItem(owner, { event_date });
      return (await pool.execute("SELECT DATE_FORMAT(event_date, '%Y-%m-%d') AS day FROM items WHERE id = ?", [id]))[0][0].day;
    };
    expect(await day('5/3/2026')).toBe('2026-03-05');
    expect(await day('05-03-2026')).toBe('2026-03-05');
    expect(await day('2026-03-05')).toBe('2026-03-05');
  });

  test('the edit form shows the saved date as dd/mm/yyyy and saving it again keeps it', async () => {
    const id = await createItem(owner, { event_date: '2026-10-05' });
    const page = (await owner.get(`/items/${id}/edit`)).text;
    expect(page).toContain('value="05/10/2026"');

    await postItem(owner, `/items/${id}`, { event_date: '05/10/2026', title: 'Edited' });
    const [[row]] = await pool.execute("SELECT DATE_FORMAT(event_date, '%Y-%m-%d') AS day FROM items WHERE id = ?", [id]);
    expect(row.day).toBe('2026-10-05');
  });

  test('a refused date is shown again as typed, with a message, and nothing is saved', async () => {
    const res = await postItem(owner, '/items', { event_date: '31/04/2026', title: 'Never saved' });
    expect(res.status).toBe(302);
    const page = (await owner.get(res.headers.location)).text;
    expect(page).toContain('Enter a valid date, such as 25/12/2026.');
    expect(page).toContain('value="31/04/2026"');
    const [rows] = await pool.execute("SELECT id FROM items WHERE title = 'Never saved'");
    expect(rows).toEqual([]);
  });

  test('a date in the future is refused when typed as dd/mm/yyyy', async () => {
    await postItem(owner, '/items', { event_date: '01/01/2999', title: 'Future item' });
    const [rows] = await pool.execute("SELECT id FROM items WHERE title = 'Future item'");
    expect(rows).toEqual([]);
  });

  test('the search filters show dd/mm/yyyy and read it back', async () => {
    await createItem(owner, { title: 'Sept item', event_date: '01/09/2026' });
    await createItem(owner, { title: 'Oct item', event_date: '05/10/2026' });

    const page = (await other.get('/items?from=01%2F10%2F2026&to=31%2F10%2F2026')).text;
    expect(page).toContain('><bdi>Oct item</bdi></a>');
    expect(page).not.toContain('>Sept item</a>');
    expect(page).toContain('value="01/10/2026"');
    expect(page).toContain('value="31/10/2026"');
    expect(page).not.toContain('type="date"');

    // The links to other pages carry ISO, which is read the same way.
    expect((await other.get('/items?from=2026-10-01')).text).toContain('><bdi>Oct item</bdi></a>');
  });

  test('a filter that is not a date is ignored, and shown empty', async () => {
    const page = (await other.get('/items?from=31%2F04%2F2026&to=soon')).text;
    expect(page).toMatch(/id="from"[^>]*value=""/);
    expect(page).toMatch(/id="to"[^>]*value=""/);
  });

  test('the date picker files are served from the project, not a CDN', async () => {
    const script = await request(app).get('/vendor/flatpickr.min.js');
    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toMatch(/javascript/);
    expect(script.text).toContain('flatpickr');
    const css = await request(app).get('/vendor/flatpickr.min.css');
    expect(css.status).toBe(200);
    expect(css.headers['content-type']).toMatch(/css/);
    expect((await request(app).get('/js/date-field.js')).status).toBe(200);

    const page = (await owner.get('/items/new?type=lost')).text;
    expect(page).not.toMatch(/https?:\/\/[^"']*(cdn|jsdelivr|unpkg)/i);
  });
});

describe('home page', () => {
  test('lists recent open items and both report actions when logged in', async () => {
    await createItem(owner);

    const { text } = await other.get('/');

    expect(text).toContain('Black backpack');
    expect(text).toContain('Report lost');
    expect(text).toContain('Report found');
  });

  test('has a section for found items, photos first, and one for lost items', async () => {
    await createItem(owner, { title: 'Older with photo' }, [[PNG, 'a.png']]);
    await createItem(owner, { title: 'Newer without photo' });
    await createItem(owner, { title: 'Missing scarf', type: 'lost' });

    const { text } = await other.get('/');
    const [, found, lost] = text.split('<section class="home-section"');

    expect(found).toContain('Recently found');
    expect(found.indexOf('Older with photo')).toBeGreaterThan(-1);
    expect(found.indexOf('Older with photo')).toBeLessThan(found.indexOf('Newer without photo'));
    expect(found).not.toContain('Missing scarf');
    expect(lost).toContain('Recently lost');
    expect(lost).toContain('Missing scarf');
  });

  test('shows visitors the landing section and no items', async () => {
    await createItem(owner);

    const { text } = await request(app).get('/');

    expect(text).toContain('href="/register"');
    expect(text).not.toContain('Black backpack');
  });
});

describe('page layout and navbar', () => {
  const mainTag = (html) => html.match(/<main[^>]*>/)[0];
  const current = (html) => [...html.matchAll(/<a [^>]*aria-current=page[^>]*>/g)].map((match) => match[0]);

  test.each([
    ['/items', 'wide'],
    ['/items/mine', 'wide'],
    ['/items/new?type=lost', 'form'],
    ['/profile', 'form'],
    ['/notifications', 'form'],
  ])('%s uses the %s page width', async (url, width) => {
    expect(mainTag((await owner.get(url)).text)).toContain(`data-width="${width}"`);
  });

  test('the log in and register pages use the narrow width', async () => {
    expect(mainTag((await request(app).get('/login')).text)).toContain('data-width="auth"');
    expect(mainTag((await request(app).get('/register')).text)).toContain('data-width="auth"');
  });

  test.each([
    ['/items', 'href="/items"'],
    ['/items/mine', 'href="/items/mine"'],
    ['/items/new?type=lost', 'href="/items/new?type=lost"'],
    ['/items/new?type=found', 'href="/items/new?type=found"'],
    ['/notifications', 'href="/notifications"'],
    ['/profile', 'href="/profile"'],
  ])('%s marks exactly one navbar link as the current page', async (url, link) => {
    const marked = current((await owner.get(url)).text);
    expect(marked).toHaveLength(1);
    expect(marked[0]).toContain(link);
  });

  test('the report links show a red and a green dot', async () => {
    const page = (await owner.get('/items')).text;
    expect(page).toMatch(/nav-dot-lost[^>]*><\/span>Report lost/);
    expect(page).toMatch(/nav-dot-found[^>]*><\/span>Report found/);
  });

  test('a ?type= that is not lost or found marks no report link', async () => {
    expect(current((await owner.get('/items/new?type=%3Cscript%3E')).text)).toEqual([]);
  });
});

describe('item page layout', () => {
  test('shows what it is, where and when in one details panel', async () => {
    const id = await createItem(owner, { building: 'Building H', room: 'h204', spot: 'Corridor', event_date: '20/12/2026' });
    const page = (await other.get(`/items/${id}`)).text;

    const panel = page.match(/<section class="facts-panel"[\s\S]*?<\/section>/)[0];
    expect(panel).toContain('Bags');
    expect(panel).toContain('Black');
    expect(panel).toContain('<strong>Building H</strong>');
    // The part in brackets is its own, quieter line.
    expect(panel).toContain('Basic Sciences &amp; Humanities');
    expect(panel).toContain('Room H204 · Corridor · Main Campus (Mushaqar)');
    expect(panel).toContain('Found on 20 Dec 2026');
    expect(panel).toMatch(/Reported by <bdi>[^<]+<\/bdi> · (Just now|\d+ min ago)/);
    expect(panel).toContain('icon-pin');
    expect(panel).toContain('icon-calendar');
  });

  test.each([
    ['Electronics', 'cat-electronics'],
    ['ID & Cards', 'cat-cards'],
    ['Keys', 'cat-keys'],
    ['Bags', 'cat-bags'],
    ['Books & Stationery', 'cat-books'],
    ['Clothing', 'cat-clothing'],
    ['Accessories', 'cat-accessories'],
    ['Other', 'icon-package'],
  ])('with no photo, a %s item shows its category icon and a "No photo" caption', async (category, icon) => {
    const id = await createItem(owner, { category });
    const page = (await other.get(`/items/${id}`)).text;
    const box = page.match(/<div class="photo photo-none">[\s\S]*?<\/div>/)[0];
    expect(box).toContain(icon);
    expect(box).toContain('<span class="photo-none-caption">No photo</span>');
    // It is not an image, so nothing can be mistaken for a photo of the item.
    expect(page).not.toMatch(/<img class="photo"/);
  });

  test('the list and the matches use the same placeholder', async () => {
    await createItem(owner, { category: 'Keys', title: 'Placeholder in the list' });
    const list = (await other.get('/items?q=Placeholder+in+the+list')).text;
    expect(list).toContain('icon-cat-keys');
    expect(list).toContain('No photo');
  });

  test('the report link is the last thing in the details, after the claim form', async () => {
    const id = await createItem(owner);
    const page = (await other.get(`/items/${id}`)).text;
    expect(page.indexOf('Is this yours?')).toBeGreaterThan(-1);
    expect(page.indexOf('Something wrong with this item?')).toBeGreaterThan(page.indexOf('Send claim'));
    expect(page).toContain('class="report-box"');
  });

  test('the owner sees Edit and Delete together, and no claim or report form', async () => {
    const id = await createItem(owner);
    const page = (await owner.get(`/items/${id}`)).text;
    const actions = page.match(/<div class="owner-actions">[\s\S]*?<\/details>/)[0];
    expect(actions).toContain(`href="/items/${id}/edit"`);
    expect(actions).toContain('Delete this item');
    expect(page).not.toContain('Is this yours?');
    expect(page).not.toContain('report-box');
  });

  test('suggested matches show the score as a pill, a count, and the reasons as chips', async () => {
    const lost = await createItem(owner, { type: 'lost', title: 'My lost bag' });
    await createItem(other, { type: 'found', title: 'A found bag' });
    const page = (await owner.get(`/items/${lost}`)).text;
    expect(page).toMatch(/Suggested matches <span class="count">1<\/span>/);
    expect(page).toMatch(/<span class="match-pill">\d+% match<\/span>/);
    expect(page).toContain('<ul class="chips" aria-label="Why it matches">');
    expect(page).toMatch(/<li>Same category<\/li>/);
  });
});

describe('report and edit form layout', () => {
  const sections = (html) => [...html.matchAll(/<legend>([^<]+)<\/legend>([\s\S]*?)<\/fieldset>/g)].map((match) => [match[1], match[2]]);

  test('groups the fields into three labelled sections', async () => {
    const page = (await owner.get('/items/new?type=lost')).text;
    const found = sections(page);
    expect(found.map(([name]) => name)).toEqual(['What is it?', 'Where and when', 'Details']);

    const has = (section, ...ids) => ids.forEach((id) => expect(section).toContain(`id="${id}"`));
    has(found[0][1], 'title', 'category', 'color');
    has(found[1][1], 'event_date', 'campus', 'building', 'spot', 'room');
    has(found[2][1], 'description', 'photo');
  });

  test('puts the date next to the campus, and the primary button before Cancel as a button', async () => {
    const page = (await owner.get('/items/new?type=lost')).text;
    expect(page).toMatch(/field-row field-row-2[\s\S]*?id="event_date"[\s\S]*?id="campus"/);
    expect(page).toMatch(/<button class="button" type="submit">Report lost item<\/button>\s*<a class="button button-secondary" href="\/">Cancel<\/a>/);
  });

  test('the edit form has the same sections and cancels back to the item', async () => {
    const id = await createItem(owner);
    const page = (await owner.get(`/items/${id}/edit`)).text;
    expect(sections(page)).toHaveLength(3);
    expect(page).toContain(`<a class="button button-secondary" href="/items/${id}">Cancel</a>`);
  });
});

describe('cards, browse filters and empty states', () => {
  test('a card shows the place and the date with their icons, and the category', async () => {
    await createItem(owner, { title: 'Card test bag', room: 'h204', event_date: '20/12/2026' });
    const page = (await other.get('/items?q=Card+test+bag')).text;
    const card = page.match(/<li class="card">[\s\S]*?<\/li>/)[0];
    expect(card).toMatch(/<p class="meta">\s*<svg class="icon icon-pin[\s\S]*?<span>Building H · Room H204 · Corridor<\/span>/);
    expect(card).toMatch(/<p class="meta">\s*<svg class="icon icon-calendar[\s\S]*?<span>Found on 20 Dec 2026 · Bags<\/span>/);
  });

  test('the main filters are always shown, the others are under More filters', async () => {
    const page = (await other.get('/items')).text;
    const more = page.match(/<details class="more-filters"[\s\S]*?<\/details>/)[0];
    ['color', 'campus', 'building', 'spot', 'room', 'status'].forEach((id) => expect(more).toContain(`id="${id}"`));
    const rest = page.replace(more, '');
    ['q', 'type', 'category', 'from', 'to'].forEach((id) => expect(rest).toContain(`id="${id}"`));
    expect(more).not.toMatch(/^<details class="more-filters" open/);
  });

  test('More filters starts open when one of its filters is set', async () => {
    expect((await other.get('/items?color=Black')).text).toMatch(/<details class="more-filters" open>/);
    expect((await other.get('/items?status=any')).text).toMatch(/<details class="more-filters" open>/);
    expect((await other.get('/items?type=lost')).text).not.toMatch(/<details class="more-filters" open>/);
  });

  test('active filters are chips that each remove just that filter', async () => {
    const page = (await other.get('/items?type=lost&color=Black&from=2026-10-01&q=bag')).text;
    const chips = page.match(/<ul class="chips chips-filters"[\s\S]*?<\/ul>/)[0];
    expect(chips).toContain('Type: Lost');
    expect(chips).toContain('Color: Black');
    expect(chips).toContain('From: 01/10/2026');
    expect(chips).toContain('Keyword: bag');
    // Removing the color keeps the rest, and no empty parameters.
    expect(chips).toContain('href="/items?q=bag&amp;type=lost&amp;from=2026-10-01&amp;status=open"');
    expect(chips).toContain('aria-label="Remove filter Color: Black"');
  });

  test('there are no chips without filters, and the default status is not a chip', async () => {
    expect((await other.get('/items')).text).not.toContain('chips-filters');
    expect((await other.get('/items?status=returned')).text).toContain('Status: Returned');
  });

  test('a search with no results explains what to do and offers the next step', async () => {
    const page = (await other.get('/items?q=nothingmatchesthis')).text;
    expect(page).toContain('No items match these filters');
    expect(page).toContain('icon-search');
    expect(page).toContain('href="/items"');
  });

  test('my items with nothing reported shows an empty state with both report buttons', async () => {
    const fresh = await signIn('Nina Newcomer');
    const page = (await fresh.get('/items/mine')).text;
    expect(page).toContain('You have not reported anything yet');
    expect(page).toContain('icon-package');
    expect(page).toContain('href="/items/new?type=lost"');
    expect(page).toContain('href="/items/new?type=found"');
  });

  test('the home page report buttons are luggage tags that link to the forms', async () => {
    const page = (await other.get('/')).text;
    expect(page).toMatch(/<a class="tag-cta tag-cta-lost" href="\/items\/new\?type=lost">/);
    expect(page).toMatch(/<a class="tag-cta tag-cta-found" href="\/items\/new\?type=found">/);
  });

  test('the landing page shows an example match, hidden from screen readers except for one description', async () => {
    const page = (await request(app).get('/')).text;
    expect(page).toContain('class="match-example" role="img"');
    expect(page).toContain('aria-label="Example: a lost black wallet and a found black wallet, a 95% match"');
    expect(page).toContain('95% match');
    expect(page).toContain('href="/register"');
  });

  test('log in and register show their title inside one panel, with the other page linked below', async () => {
    const login = (await request(app).get('/login')).text;
    expect(login).toMatch(/<section class="panel auth-card">\s*<h1>Log in<\/h1>\s*<form class="form form-auth"/);
    expect(login).toMatch(/<p class="auth-switch">No account yet\? <a href="\/register">Register<\/a><\/p>/);
    const register = (await request(app).get('/register')).text;
    expect(register).toMatch(/<section class="panel auth-card">\s*<h1>Create an account<\/h1>/);
    expect(register).toContain('<p class="auth-switch">Already registered?');
  });
});

