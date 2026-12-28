// Walks through the whole site as the demo accounts, checks every flow and takes the README screenshots into docs/screenshots/
// (npm run screenshots). Never touches the dev database: it loads only the made-up demo story into the test database, starts
// its own server on port 3100 and removes the demo accounts at the end. Passwords are random per run. Needs: npx playwright install chromium
process.env.NODE_ENV = 'test'; // before the config loads: .env.test, findit_test, temp uploads

const crypto = require('crypto');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const mysql = require('mysql2/promise');
const sharp = require('sharp');
const OTPAuth = require('otpauth');
const { chromium } = require('playwright');
const env = require('../src/config/env');
const STRICT_MODE = require('../src/config/sql-mode');
const { UPLOAD_DIR } = require('../src/config/multer');
const { loadDemo } = require('../database/demo');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const PORT = 3100;
const BASE = `http://localhost:${PORT}`;
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

const passwords = { student: crypto.randomBytes(12).toString('base64url'), admin: crypto.randomBytes(12).toString('base64url') };
const EMAILS = { layla: 'demo1', omar: 'demo2', rana: 'demo3', yousef: 'demo4', dana: 'demo5' };

const problems = [];
const passed = [];

// ---------------------------------------------------------------- small helpers

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

// one step; a failure is recorded and the run goes on, so one run lists everything that is broken
async function step(name, work) {
  try {
    await work();
    passed.push(name);
    console.log(`  ok   ${name}`);
  } catch (error) {
    problems.push(`${name}: ${error.message}`);
    console.log(`  FAIL ${name}: ${error.message}`);
  }
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(BASE);
      if (response.ok) return;
    } catch { /* not up yet */ }
    await new Promise((resolve) => { setTimeout(resolve, 500); });
  }
  throw new Error('The server did not start');
}

// small picture to upload (never a real photo)
async function makePicture(name, color) {
  const file = path.join(os.tmpdir(), `findit-shot-${name}.png`);
  await sharp({ create: { width: 640, height: 480, channels: 3, background: color } }).png().toFile(file);
  return file;
}

async function login(browser, who) {
  const context = await browser.newContext({ viewport: DESKTOP });
  const page = await context.newPage();
  watch(page, who);
  const email = who === 'admin' ? 'demo.admin@findit.local' : `${EMAILS[who]}@findit.local`;
  await page.goto(`${BASE}/login`);
  await page.fill('#email', email);
  await page.fill('#password', who === 'admin' ? passwords.admin : passwords.student);
  await Promise.all([page.waitForURL((url) => !url.pathname.startsWith('/login')), page.click('main form.form button[type=submit]')]);
  return { context, page, who };
}

// records browser errors and broken requests: a page can look fine with a failing image
function watch(page, who) {
  page.on('pageerror', (error) => problems.push(`[${who}] page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && !/status of 404|status of 403/.test(message.text())) {
      problems.push(`[${who}] console error: ${message.text()}`);
    }
  });
  page.on('response', (response) => {
    const url = response.url();
    if (url.startsWith(BASE) && response.status() >= 500) problems.push(`[${who}] ${response.status()} for ${url}`);
    if (process.env.DEBUG_SHOTS && url.startsWith(BASE) && !/\.(css|js|woff2?|png|svg)$/.test(url)) {
      console.log(`      [${who}] ${response.request().method()} ${response.status()} ${url.replace(BASE, '')}`);
    }
  });
}

// follows every link and picture reachable from `start` and returns those that fail
async function crawl(page, start) {
  const seen = new Set();
  const queue = [...start];
  const broken = [];
  while (queue.length > 0 && seen.size < 600) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const response = await page.request.get(`${BASE}${url}`);
    if (response.status() >= 400) { broken.push(`${response.status()} ${url}`); continue; }
    if (!(response.headers()['content-type'] || '').includes('html')) continue;
    for (const [, href] of (await response.text()).matchAll(/(?:href|src)="(\/[^"#]*)"/g)) queue.push(href.replace(/&amp;/g, '&'));
  }
  return { count: seen.size, broken };
}

// pages that scroll sideways on the narrowest phone, or wrap a button label
async function narrowProblems(page, urls) {
  const found = [];
  await page.setViewportSize({ width: 320, height: 700 });
  for (const url of urls) {
    await page.goto(`${BASE}${url}`);
    const result = await page.evaluate(() => {
      const wrapped = [...document.querySelectorAll('.button, .nav-links a')].filter((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = [...range.getClientRects()].filter((box) => box.width > 1 && box.height > 8).map((box) => box.top + box.height / 2);
        return tops.length > 0 && Math.max(...tops) - Math.min(...tops) > 14;
      }).map((el) => el.textContent.trim());
      // WCAG AA contrast and a 12px floor for every piece of text; tags are skipped (their colour is a gradient)
      const rgb = (value) => (value.match(/[\d.]+/g) || []).map(Number);
      const light = (colour) => colour.slice(0, 3).map((part) => part / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, index) => sum + v * [0.2126, 0.7152, 0.0722][index], 0);
      const behind = (el) => {
        for (let node = el; node; node = node.parentElement) {
          const colour = rgb(getComputedStyle(node).backgroundColor);
          if (colour.length === 3 || colour[3] > 0.5) return colour;
        }
        return [255, 255, 255];
      };
      const hard = [...document.querySelectorAll('body *')].filter((el) => {
        const hasText = [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim());
        if (!hasText || el.getClientRects().length === 0 || el.closest('.tag, .tag-cta, .photo-none, .visually-hidden, .skip-link, option')) return false;
        const style = getComputedStyle(el);
        const size = parseFloat(style.fontSize);
        const [a, b] = [light(rgb(style.color)), light(behind(el))];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return size < 12 || ratio < (size >= 24 || (size >= 18.66 && style.fontWeight >= 700) ? 3 : 4.5);
      }).map((el) => `${el.tagName.toLowerCase()} "${el.textContent.trim().slice(0, 30)}"`);
      return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, wrapped, hard };
    });
    if (result.hard.length > 0) found.push(`${url} hard to read: ${[...new Set(result.hard)].slice(0, 4).join(', ')}`);
    if (result.overflow > 0) found.push(`${url} scrolls sideways by ${result.overflow}px`);
    if (result.wrapped.length > 0) found.push(`${url} wraps: ${result.wrapped.join(', ')}`);
  }
  await page.setViewportSize(DESKTOP);
  return found;
}

// desktop and phone screenshots of the page as it is
async function shoot(page, name, { full = true } = {}) {
  for (const [label, size] of [['desktop', DESKTOP], ['phone', PHONE]]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, `${name}-${label}.png`), fullPage: full });
  }
  await page.setViewportSize(DESKTOP);
}

// the 6-digit code an authenticator app would show for this setup key right now
const totpNow = (secret) => new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate();

const text = (page) => page.locator('main').innerText();

async function unreadCount(page) {
  const label = await page.locator('a.bell').getAttribute('aria-label');
  const match = /(\d+) unread/.exec(label || '');
  return match ? Number(match[1]) : 0;
}

// the bell after a reload, so it is never an old number
async function freshUnread(page) {
  await page.goto(`${BASE}/notifications`);
  return unreadCount(page);
}

// opens an item by title through the search, like a student
async function openItem(page, title, type) {
  await page.goto(`${BASE}/items?q=${encodeURIComponent(title)}&status=any`);
  const card = page.locator('.card').filter({ hasText: title }).first();
  await Promise.all([page.waitForURL(/\/items\/\d+$/), card.locator('a').first().click()]);
  if (type) assert((await text(page)).toLowerCase().includes(type), `${title} is not a ${type} item`);
}

async function flash(page) {
  return (await page.locator('.flash').allInnerTexts()).join(' ');
}

async function fillItemForm(page, fields, picture) {
  await page.fill('#title', fields.title);
  await page.selectOption('#category', fields.category);
  await page.selectOption('#color', fields.color);
  await page.selectOption('#campus', fields.campus);
  await page.selectOption('#building', fields.building);
  await page.selectOption('#spot', fields.spot);
  if (fields.room) await page.fill('#room', fields.room);
  await page.fill('#event_date', fields.date);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100); // the date box settles after it loses focus
  await page.fill('#description', fields.description);
  if (picture) await page.setInputFiles('#photo', picture);
}

// ---------------------------------------------------------------- the run

async function main() {
  assert(env.db.database.endsWith('_test'), `Refusing to run against ${env.db.database}: only a *_test database is used`);
  await fs.mkdir(OUT, { recursive: true });

  const connection = await mysql.createConnection({ ...env.db, dateStrings: ['DATE'] });
  await connection.query(STRICT_MODE);
  const sql = async (query, params = []) => (await connection.query(query, params))[0];
  const idOf = async (title) => (await sql('SELECT id FROM items WHERE title = ?', [title]))[0].id;

  // clean start: no earlier demo accounts (their data goes with them)
  await connection.query("DELETE FROM users WHERE email LIKE 'demo%@findit.local'");
  await connection.query('DELETE FROM security_events'); // the log in the screenshot starts empty (test database only)
  await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
  const added = await loadDemo(connection, { items: [], passwords });
  console.log(`Loaded ${added} made-up items into ${env.db.database}.`);

  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT, env: { ...process.env, NODE_ENV: 'test', PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (chunk) => { serverLog += chunk; });
  server.stderr.on('data', (chunk) => { serverLog += chunk; });
  let browser;

  try {
    await waitForServer();
    browser = await chromium.launch();
    const pictures = {
      bottle: await makePicture('bottle', '#2f7fd0'), wallet: await makePicture('wallet', '#8a5a3c'), proof: await makePicture('proof', '#e8e1d0'),
    };

    // ------------------------------------------------------------ visitors
    console.log('Visitor');
    const visitor = await browser.newContext({ viewport: DESKTOP });
    const guest = await visitor.newPage();
    watch(guest, 'visitor');
    await step('landing page shows the match example and both buttons', async () => {
      await guest.goto(BASE);
      const page = await text(guest);
      assert(/Lost something on campus/.test(page), 'no headline');
      assert(await guest.locator('.match-example').count() === 1, 'no match example');
      assert(await guest.locator('a[href="/register"]').count() > 0, 'no Register link');
      await shoot(guest, 'landing');
    });
    await step('item pages need a login', async () => {
      await guest.goto(`${BASE}/items`);
      assert(guest.url().endsWith('/login'), `went to ${guest.url()}`);
    });
    await step('log in and register pages', async () => {
      await guest.goto(`${BASE}/login`);
      await shoot(guest, 'login');
      await guest.goto(`${BASE}/register`);
      assert((await guest.locator('#email').getAttribute('placeholder')).includes('gju.edu.jo'), 'the register page does not show the university address');
      await shoot(guest, 'register');
    });
    await step('a wrong password is refused with one message', async () => {
      await guest.goto(`${BASE}/login`);
      await guest.fill('#email', 'demo1@findit.local');
      await guest.fill('#password', 'not-the-password');
      await guest.click('main form.form button[type=submit]');
      assert(/Invalid|incorrect|wrong/i.test(await flash(guest)), 'no error shown');
    });
    await step('registration refuses an address outside the university', async () => {
      await guest.goto(`${BASE}/register`);
      await guest.fill('#first_name', 'Test');
      await guest.fill('#last_name', 'Person');
      await guest.fill('#email', 'someone@gmail.com');
      await guest.fill('#password', 'a-long-enough-password');
      await guest.fill('#confirm_password', 'a-long-enough-password');
      await guest.click('main form.form button[type=submit]');
      assert(/gju\.edu\.jo/.test(await flash(guest)), 'the address was not refused');
    });
    await visitor.close();

    // ------------------------------------------------------------ Layla: browsing and screenshots
    console.log('Layla (student)');
    const layla = await login(browser, 'layla');
    const L = layla.page;
    await step('home shows the two report buttons and recent items', async () => {
      await L.goto(BASE);
      const page = await text(L);
      assert(/Report lost/.test(page) && /Report found/.test(page), 'report buttons missing');
      assert(await L.locator('.home-section').count() === 2 && await L.locator('.card-grid a').count() === 6, 'the two home sections should show three items each');
      await shoot(L, 'home');
    });
    await step('browse lists open items, newest first, with pages', async () => {
      await L.goto(`${BASE}/items`);
      assert(await L.locator('.card-grid > li').count() > 6, 'too few cards');
      await shoot(L, 'browse');
    });
    await step('keyword search finds the backpacks', async () => {
      await L.goto(`${BASE}/items`);
      await L.fill('#q', 'backpack');
      await L.click('form[action="/items"] button[type=submit], .filters button[type=submit]');
      const page = await text(L);
      assert(/Blue backpack/.test(page), 'no backpack found');
      assert(!/Casio watch/.test(page), 'the watch should not match "backpack"');
    });
    await step('filters: type, category, more filters, active chips and clearing', async () => {
      await L.goto(`${BASE}/items`);
      await L.selectOption('#type', 'found');
      await L.selectOption('#category', 'Accessories');
      await L.locator('summary', { hasText: 'More filters' }).click();
      await L.selectOption('#campus', 'Jabal Amman Campus');
      await L.click('.filters button[type=submit], form[action="/items"] button[type=submit]');
      assert(L.url().includes('type=found') && L.url().includes('campus=Jabal'), `filters not in the address: ${L.url()}`);
      assert(await L.locator('.chips-filters').count() === 1, 'no active filter chips');
      const cards = await L.locator('.card-grid > li').count();
      assert(cards >= 1, 'a filtered search should find the Jabal Amman items');
      assert(!/Casio watch/.test(await text(L)), 'a Main Campus item is in the Jabal Amman results');
      await shoot(L, 'browse-filters');
      await L.locator('.chips-filters a').first().click();
      assert(!L.url().includes('type=found'), 'the chip did not remove its filter');
    });
    await step('date filter accepts dd/mm/yyyy and refuses nonsense', async () => {
      await L.goto(`${BASE}/items`);
      await L.fill('#from', '01/12/2026');
      await L.keyboard.press('Tab');
      await L.click('.filters button[type=submit], form[action="/items"] button[type=submit]');
      assert(/from=2026-12-01/.test(L.url()), `the date was not sent as ISO: ${L.url()}`);
      assert(await L.locator('.flash-error').count() === 0, 'the date was refused');
    });
    await step('a page past the end says so', async () => {
      await L.goto(`${BASE}/items?page=999`);
      assert(/There is no page 999/.test(await text(L)), 'no message');
    });
    await step('own lost item shows suggested matches with a score and reasons', async () => {
      await openItem(L, 'Black Samsung phone', 'lost');
      const page = await text(L);
      assert(/Black phone with a cracked corner/.test(page), 'the matching found phone is not suggested');
      assert(/\d{2,3}%/.test(page), 'no score');
      assert(/Same category/.test(page), 'no reason');
      await shoot(L, 'item-matches');
    });
    await step('an approved claim shows the finder\'s contact and a WhatsApp chat in two languages', async () => {
      await openItem(L, 'Toyota car key', 'found');
      const page = await text(L);
      assert(/approved/i.test(page), 'the claim is not shown as approved');
      assert(/Chat on WhatsApp/.test(page), 'no WhatsApp button');
      assert(/Message language/.test(page), 'no language label');
      const button = L.locator('[data-chat-link]');
      const english = await button.getAttribute('href');
      assert(english.startsWith('https://wa.me/962790000102?text='), `unexpected link ${english}`);
      await shoot(L, 'contact-whatsapp');
      // The toggle changes the message language of the same button, and back again.
      await L.locator('[data-chat-lang="ar"]').click();
      const arabic = await button.getAttribute('href');
      assert(arabic !== english && /text=%D/.test(arabic), `the Arabic link is ${arabic}`);
      await L.locator('[data-chat-lang="en"]').click();
      assert((await button.getAttribute('href')) === english, 'the English link did not come back');
    });
    await step('my items lists what Layla reported and claimed', async () => {
      await L.goto(`${BASE}/items/mine`);
      const page = await text(L);
      assert(/Black Samsung phone/.test(page), 'own item missing');
      assert(/Items I claimed/.test(page), 'claimed section missing');
      await shoot(L, 'my-items');
    });
    await step('claims on her found item show proof with a photo, and Approve / Reject', async () => {
      await openItem(L, 'Laptop charger with a long cable', 'found');
      assert(await L.locator('form[action$="/approve"]').count() === 1, 'no Approve button');
      assert(await L.locator('form[action$="/reject"]').count() === 1, 'no Reject button');
      const loaded = await L.locator('.proof-photo').evaluate((img) => img.complete && img.naturalWidth > 0);
      assert(loaded, 'the proof photo did not load');
      await shoot(L, 'claims-finder');
    });
    await step('notifications: unread first, a count in the bell, one list', async () => {
      await L.goto(`${BASE}/notifications`);
      assert((await unreadCount(L)) >= 1, 'no unread count');
      const page = await text(L);
      assert(/may match your lost item|claimed your found item|was approved/.test(page), 'no notification text');
      await shoot(L, 'notifications');
    });
    await step('report form: sections, calendar opens, pick a date, campus changes the buildings', async () => {
      await L.goto(`${BASE}/items/new?type=lost`);
      // Scrolled so that the calendar opens below the box and hides nothing.
      await L.locator('#event_date').evaluate((box) => window.scrollTo(0, box.getBoundingClientRect().top + window.scrollY - 220));
      await L.click('#event_date');
      assert(await L.locator('.flatpickr-calendar.open').count() === 1, 'the calendar did not open');
      await shoot(L, 'date-picker', { full: false });
      await L.locator('.flatpickr-day.today').click();
      const iso = await L.locator('#event_date-iso').inputValue();
      assert(/^\d{4}-\d{2}-\d{2}$/.test(iso), `the real field holds "${iso}"`);
      const shown = await L.locator('#event_date').inputValue();
      assert(/^\d{2}\/\d{2}\/\d{4}$/.test(shown), `the visible field shows "${shown}"`);
      await L.selectOption('#campus', 'Jabal Amman Campus');
      const buildings = await L.locator('#building option:not([hidden])').allInnerTexts();
      assert(buildings.some((label) => /Beit Al Sabbagh/.test(label)), 'no Jabal Amman building');
      await L.selectOption('#campus', 'Main Campus');
      await L.fill('#title', '');
      await shoot(L, 'report-form');
    });
    await step('profile shows the name and the saved WhatsApp number', async () => {
      await L.goto(`${BASE}/profile`);
      assert((await text(L)).replace(/\s/g, '').includes('790000101'), 'the saved number is not shown');
      await shoot(L, 'profile');
    });

    // ------------------------------------------------------------ Dana: the claim form
    console.log('Dana (student)');
    const dana = await login(browser, 'dana');
    const D = dana.page;
    await step('a found item of someone else offers the claim form with a proof photo field', async () => {
      await openItem(D, 'Gray zip-up hoodie', 'found');
      assert(await D.locator('#proof').count() === 1, 'no proof field');
      assert(await D.locator('input[type=file]#photo').count() === 1, 'no photo field');
      await shoot(D, 'claim-form');
    });

    // ------------------------------------------------------------ the flows that change data
    console.log('Flows that change data');
    const omar = await login(browser, 'omar');
    const rana = await login(browser, 'rana');
    const yousef = await login(browser, 'yousef');
    const O = omar.page;
    const R = rana.page;
    const Y = yousef.page;

    await step('Omar reports a found item with a typed date and a photo', async () => {
      await O.goto(`${BASE}/items/new?type=found`);
      await fillItemForm(O, {
        title: 'Blue water bottle', category: 'Accessories', color: 'Blue', campus: 'Main Campus', building: 'Building M',
        spot: 'Lab', room: 'M105', date: '25/12/2026', description: 'Found next to a computer in the lab.',
      }, pictures.bottle);
      await Promise.all([O.waitForURL(/\/items\/\d+$/), O.click('main form.form button[type=submit]')]);
      assert(/Blue water bottle/.test(await text(O)), 'the new item page is not shown');
      assert(/Room M105/.test(await text(O)), 'the room is missing');
      assert(/25 Dec 2026/.test(await text(O)), 'the typed date was not read as day first');
      const loaded = await O.locator('.item-media img, img.item-photo').first().evaluate((img) => img.complete && img.naturalWidth > 0);
      assert(loaded, 'the uploaded photo does not show');
    });
    await step('a bad report is refused and keeps what was typed', async () => {
      await O.goto(`${BASE}/items/new?type=lost`);
      await fillItemForm(O, {
        title: 'Test item', category: 'Keys', color: 'Black', campus: 'Main Campus', building: 'Building M',
        spot: 'Lab', room: 'H105', date: '31/02/2026', description: 'x',
      });
      // The calendar must not quietly turn 31 February into 3 March.
      assert((await O.locator('#event_date').inputValue()) === '31/02/2026', `the typed date became ${await O.locator('#event_date').inputValue()}`);
      assert(/real date/.test(await O.locator('#event_date').evaluate((box) => box.validationMessage)), 'no message about the date');
      await O.click('main form.form button[type=submit]');
      assert(O.url().includes('/items/new'), 'the form was sent with an impossible date');
      // Fixing the date and sending it shows the server's own checks: H105 is not a Building M room.
      await O.fill('#event_date', '28/02/2026');
      await O.keyboard.press('Tab');
      await O.click('main form.form button[type=submit]');
      assert(await O.locator('.flash-error').count() === 1, 'no error list from the server');
      assert(/Room/.test(await flash(O)), `the wrong room was accepted: ${await flash(O)}`);
      assert((await O.locator('#title').inputValue()) === 'Test item', 'the form lost what was typed');
    });
    await step('Layla reports a lost wallet and the finder of a matching wallet is told', async () => {
      const before = await freshUnread(R);
      await L.goto(`${BASE}/items/new?type=lost`);
      await fillItemForm(L, {
        title: 'My black wallet', category: 'Accessories', color: 'Black', campus: 'Main Campus', building: 'Building E',
        spot: 'Corridor', room: '', date: '12/12/2026', description: 'Lost it in the corridor of Building E.',
      }, pictures.wallet);
      await Promise.all([L.waitForURL(/\/items\/\d+$/), L.click('main form.form button[type=submit]')]);
      assert(/Black wallet/.test(await text(L)), 'the wallet that was found is not suggested');
      const now = await freshUnread(R);
      // Rana also has found glasses: black accessories match a black wallet (60 points) on another campus.
      assert(now >= before + 1, `Rana had ${before} unread and now has ${now}`);
      assert(/My black wallet/.test(await text(R)), 'the notification does not name the new item');
    });
    await step('Dana claims an item with proof and a photo, and the finder is told', async () => {
      const before = await freshUnread(R);
      await D.fill('#proof', 'It is a gray zip-up with a small tear in the left pocket and my name inside the hood.');
      await D.setInputFiles('#photo', pictures.proof);
      await Promise.all([D.waitForLoadState('load'), D.click('.claim-box form button[type=submit]')]);
      assert(/Your claim/.test(await text(D)), 'the claim is not shown');
      assert(/Pending/.test(await text(D)), 'the claim is not pending');
      assert((await freshUnread(R)) === before + 1, `the finder was not told (bell ${before} -> ${await unreadCount(R)}; ${JSON.stringify(await sql("SELECT u.email, n.type, n.is_read, n.created_at FROM notifications n JOIN users u ON u.id = n.user_id ORDER BY n.id DESC LIMIT 3"))})`);
    });
    await step('a second claim by the same student is refused', async () => {
      await openItem(D, 'Gray zip-up hoodie', 'found');
      assert(await D.locator('#proof').count() === 0, 'the form is offered again');
    });
    await step('a short proof is refused', async () => {
      await openItem(Y, 'Gray zip-up hoodie', 'found');
      await Y.fill('#proof', 'mine');
      await Y.evaluate(() => document.querySelector('#proof').removeAttribute('minlength'));
      await Y.click('.claim-box form button[type=submit]');
      assert(await Y.locator('.flash-error').count() === 1, 'a four-letter proof was accepted');
    });
    await step('nobody can claim their own item', async () => {
      await openItem(R, 'Gray zip-up hoodie', 'found');
      assert(await R.locator('#proof').count() === 0, 'the finder can claim their own item');
    });
    await step('the finder sees the claim with its photo; a stranger cannot open the proof photo', async () => {
      await R.reload();
      assert(/gray zip-up with a small tear/.test(await text(R)), 'the proof is not shown to the finder');
      const src = await R.locator('.proof-photo').first().getAttribute('src');
      const own = await R.request.get(`${BASE}${src}`);
      assert(own.status() === 200, `the finder gets ${own.status()}`);
      const stranger = await Y.request.get(`${BASE}${src}`);
      assert(stranger.status() === 404, `a stranger gets ${stranger.status()}`);
    });
    await step('Rana approves: the item is claimed, Dana is told and sees the contact', async () => {
      const before = await freshUnread(dana.page);
      await Promise.all([R.waitForLoadState('load'), R.locator('form[action$="/approve"]').first().locator('button').click()]);
      assert(/Claimed/.test(await text(R)), 'the item is not claimed');
      assert(/Chat on WhatsApp/.test(await text(R)), 'the finder does not see the claimant\'s contact');
      assert((await freshUnread(D)) === before + 1, 'the claimant was not told');
      assert(/was approved/.test(await text(D)), 'no approval message');
      await openItem(D, 'Gray zip-up hoodie', 'found');
      assert(/rana\.khoury|demo3@findit\.local/.test(await text(D)), 'the claimant does not see the finder\'s email');
    });
    await step('a stranger never sees the email or number of an approved claim', async () => {
      await openItem(Y, 'Gray zip-up hoodie');
      const page = await Y.content();
      assert(!/demo3@findit\.local|demo5@findit\.local|0000 103|790000103|790000105/.test(page), 'contact details leaked');
    });
    await step('Rana marks it returned', async () => {
      await openItem(R, 'Gray zip-up hoodie');
      await Promise.all([R.waitForLoadState('load'), R.locator('form[action$="/return"] button').click()]);
      assert(/Returned/.test(await text(R)), 'the item is not returned');
      assert(await R.locator('form[action$="/return"]').count() === 0, 'the button is still offered');
    });
    await step('Rana rejects a claim: Omar sees it was not accepted and is told', async () => {
      const before = await freshUnread(O);
      await openItem(R, 'Black-frame glasses', 'found');
      await Promise.all([R.waitForLoadState('load'), R.locator('form[action$="/reject"] button').first().click()]);
      assert((await freshUnread(O)) === before + 1, 'the claimant was not told');
      assert(/was not accepted/.test(await text(O)), 'no rejection message');
    });
    await step('opening a notification marks it read and goes to the item; "Mark all" clears the bell', async () => {
      await O.goto(`${BASE}/notifications`);
      const before = await unreadCount(O);
      assert(before >= 1, 'nothing unread to open');
      await Promise.all([O.waitForURL(/\/items\/\d+$/), O.locator('main form[action$="/open"] button').first().click()]);
      assert((await unreadCount(O)) === before - 1, 'the count did not go down');
      await O.goto(`${BASE}/notifications`);
      if ((await unreadCount(O)) > 0) await O.getByRole('button', { name: /Mark all as read/ }).click();
      assert((await unreadCount(O)) === 0, 'the bell still shows unread notifications');
    });
    await step('profile: change the name and back, change the WhatsApp number, remove it, add it again', async () => {
      await D.goto(`${BASE}/profile`);
      await D.fill('#last_name', 'Tarawneh Test');
      await D.locator('form[action="/profile/name"] button[type=submit]').click();
      assert(/Tarawneh Test/.test(await text(D)), 'the new name is not shown');
      await D.fill('#last_name', 'Tarawneh');
      await D.locator('form[action="/profile/name"] button[type=submit]').click();
      await D.goto(`${BASE}/profile`);
      await D.getByRole('button', { name: 'Remove' }).click();
      assert(!(await text(D)).replace(/\s/g, '').includes('790000105'), 'the number was not removed');
      await D.selectOption('#phone_country', { index: 0 }).catch(() => {});
      await D.fill('#phone', '0790000105');
      await D.locator('form[action="/profile"] button[type=submit]').click();
      assert((await text(D)).replace(/\s/g, '').includes('790000105'), `the number was not saved: ${await flash(D)}`);
    });
    await step('a number that is not valid is refused', async () => {
      await D.goto(`${BASE}/profile?edit=1`);
      await D.fill('#phone', '123');
      await D.locator('form[action="/profile"] button[type=submit]').click();
      assert(await D.locator('.flash-error').count() === 1, 'a number with three digits was accepted');
    });
    await step('Yousef reports an item as suspicious, once; its owner never sees the form', async () => {
      await openItem(Y, 'Chemistry textbook', 'lost');
      await Y.locator('.report-box summary').click();
      await Y.fill('.report-box textarea', 'This looks like a copy of another post, I think it was posted twice.');
      await Y.locator('.report-box form button[type=submit]').click();
      assert(/reported this item|You reported/.test(await text(Y)), 'no confirmation');
      assert(await Y.locator('.report-box form').count() === 0, 'the form is offered a second time');
      await openItem(D, 'Gold bracelet');
      assert(await D.locator('.report-box').count() === 0, 'the owner is offered the report form');
    });
    await step('a hidden item is a 404 for students and visible to the admin', async () => {
      const id = await idOf('Knitted beanie');
      const student = await L.goto(`${BASE}/items/${id}`);
      assert(student.status() === 404, `a student gets ${student.status()}`);
      const admin = await login(browser, 'admin');
      const seen = await admin.page.goto(`${BASE}/items/${id}`);
      assert(seen.status() === 200, `the admin gets ${seen.status()}`);
      const browse = await admin.page.goto(`${BASE}/items?q=beanie&status=any`);
      assert(browse.status() === 200 && !/Knitted beanie/.test(await text(admin.page)), 'a hidden item is listed in browse');
      await admin.context.close();
    });
    await step('the owner edits an item, then deletes it', async () => {
      await openItem(O, 'Blue water bottle', 'found');
      await Promise.all([O.waitForURL(/\/edit$/), O.getByRole('link', { name: 'Edit item' }).click()]);
      await O.fill('#title', 'Blue steel water bottle');
      await Promise.all([O.waitForURL(/\/items\/\d+$/), O.getByRole('button', { name: 'Save changes' }).click()]);
      assert(/Changes saved/.test(await flash(O)), 'no confirmation of the edit');
      await O.locator('.delete-box summary').click();
      await Promise.all([O.waitForURL(/\/items\/mine$/), O.getByRole('button', { name: 'Delete item' }).click()]);
      assert(/Item deleted/.test(await flash(O)), 'no confirmation of the delete');
    });
    await step('a claimed item: only the approved claimant can report a handover problem', async () => {
      await openItem(L, 'Toyota car key', 'found');
      assert(/Report a problem with the handover/.test(await text(L)), 'the claimant has no handover link');
      await L.locator('.report-box summary').click();
      await L.fill('.report-box textarea', 'The finder has not answered my messages for three days.');
      await L.locator('.report-box form button[type=submit]').click();
      assert(/look into the handover/.test(await flash(L)), `no confirmation: ${await flash(L)}`);
      await openItem(D, 'Toyota car key', 'found');
      assert(await D.locator('.report-box').count() === 0, 'another student is offered a report link');
    });
    await step('log out ends the session', async () => {
      await Y.goto(BASE);
      await Promise.all([Y.waitForLoadState('load'), Y.locator('form[action="/logout"] button').click()]);
      await Y.goto(`${BASE}/items`);
      assert(Y.url().endsWith('/login'), 'still logged in after logging out');
    });

    // ------------------------------------------------------------ the admin: every action
    console.log('Admin');
    const adminSession = await login(browser, 'admin');
    const A = adminSession.page;
    const stat = async (label) => Number(await A.locator('.stat').filter({ hasText: label }).first().locator('.stat-value').innerText());
    // a string in hasText ignores case ("Black wallet" would match "My black wallet"), so use a case-sensitive pattern
    const rowOf = (page, title) => page.locator('.admin-row').filter({ hasText: new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first();
    // a form post redirects: wait for that navigation (the old load event already happened)
    const submit = (page, button) => Promise.all([page.waitForNavigation(), button.click()]);

    await step('a student gets 403 on every admin page; a visitor is sent to log in', async () => {
      for (const url of ['/admin', '/admin/users', '/admin/items', '/admin/reports', '/admin/security']) {
        const response = await L.goto(`${BASE}${url}`);
        assert(response.status() === 403, `${url} gives a student ${response.status()}`);
      }
      assert(await L.locator('a[href="/admin"]').count() === 0, 'a student sees the Admin link');
      const guestContext = await browser.newContext();
      const guestPage = await guestContext.newPage();
      await guestPage.goto(`${BASE}/admin`);
      assert(guestPage.url().endsWith('/login'), `a visitor went to ${guestPage.url()}`);
      await guestContext.close();
    });
    await step('the dashboard shows the counts of the database, the waiting reports and the log', async () => {
      await A.goto(`${BASE}/admin`);
      assert(await A.locator('.nav-links a[href="/admin"][aria-current=page]').count() === 1, 'the Admin link is not marked');
      const total = (await sql('SELECT COUNT(*) AS n FROM items'))[0].n;
      assert((await stat('All items')) === total, `All items shows ${await stat('All items')}, the database has ${total}`);
      const accounts = (await sql('SELECT COUNT(*) AS n FROM users'))[0].n;
      assert((await stat('Accounts')) === accounts, 'Accounts does not match the database');
      const waiting = (await sql("SELECT COUNT(*) AS n FROM reports WHERE status = 'pending'"))[0].n;
      assert(waiting >= 3 && (await stat('Reports waiting')) === waiting, `waiting reports show ${await stat('Reports waiting')}, the database has ${waiting}`);
      const claims = (await sql("SELECT COUNT(*) AS n FROM claims WHERE status = 'pending'"))[0].n;
      assert((await stat('Claims waiting')) === claims, 'pending claims do not match');
      assert((await stat('Returned this month')) >= 1, 'no item was returned this month (Rana returned one a moment ago)');
      assert(await A.locator('.admin-log li').count() >= 2, 'the demo admin log is empty');
    });
    await step('users: search, disable a student (logged out, cannot log in), enable again, never yourself', async () => {
      await A.goto(`${BASE}/admin/users`);
      await A.fill('#q', 'demo5@findit');
      await submit(A, A.locator('main form.filters button[type=submit]'));
      assert(await A.locator('.admin-row').count() === 1, 'the search did not narrow the list to Dana');
      await submit(A, rowOf(A, 'demo5@findit.local').getByRole('button', { name: /Disable/ }));
      // The account itself is checked rather than the message: the integration tests cover the message.
      assert((await sql("SELECT is_active FROM users WHERE email = 'demo5@findit.local'"))[0].is_active === 0, 'the account is still active');
      assert(await rowOf(A, 'demo5@findit.local').locator('.status-hidden').count() === 1, 'no Disabled badge');
      await D.goto(`${BASE}/items`);
      assert(D.url().endsWith('/login'), 'Dana is still logged in after being disabled');
      const retry = await browser.newContext();
      const retryPage = await retry.newPage();
      await retryPage.goto(`${BASE}/login`);
      await retryPage.fill('#email', 'demo5@findit.local');
      await retryPage.fill('#password', passwords.student);
      watch(retryPage, 'retry');
      await Promise.all([retryPage.waitForResponse((response) => response.url() === `${BASE}/login` && response.request().method() === 'GET'), retryPage.click('main form.form button[type=submit]')]);
      assert(/disabled/.test(await flash(retryPage)), `a disabled student was not refused: ${retryPage.url()} ${await retryPage.locator('main').innerText()}`);
      await retry.close();
      await A.goto(`${BASE}/admin/users?status=disabled`);
      await shoot(A, 'admin-users');
      await submit(A, rowOf(A, 'demo5@findit.local').getByRole('button', { name: /Enable/ }));
      assert((await sql("SELECT is_active FROM users WHERE email = 'demo5@findit.local'"))[0].is_active === 1, 'the account is still disabled');
      const again = await login(browser, 'dana');
      assert(!again.page.url().includes('/login'), 'Dana cannot log in after being enabled');
      await again.context.close();
      // Admin accounts have no button, so nobody can disable themselves or another admin.
      await A.goto(`${BASE}/admin/users?q=demo.admin`);
      assert(await rowOf(A, 'demo.admin@findit.local').locator('button').count() === 0, 'an admin account has a Disable button');
    });
    await step('users: reset a student\'s two-factor login after ticking the box', async () => {
      // a student with two-factor on; the secret is never read here
      await sql("UPDATE users SET totp_enabled = TRUE, totp_secret = 'x' WHERE email = 'demo4@findit.local'");
      await A.goto(`${BASE}/admin/users?q=demo4`);
      const row = rowOf(A, 'demo4@findit.local');
      await row.locator('summary').click();
      await row.locator('input[name=confirm]').check();
      await submit(A, row.getByRole('button', { name: 'Reset two-factor login' }));
      assert(/Two-factor login was reset/.test(await flash(A)), `no confirmation: ${await flash(A)}`);
      assert((await sql("SELECT totp_enabled FROM users WHERE email = 'demo4@findit.local'"))[0].totp_enabled === 0, 'still on');
    });
    await step('items: hidden ones are listed, hide and unhide change what students see', async () => {
      await A.goto(`${BASE}/admin/items?visibility=hidden`);
      assert(/Knitted beanie/.test(await text(A)), 'the hidden beanie is not listed');
      assert(!/Casio watch/.test(await text(A)), 'a visible item is in the hidden filter');
      await A.goto(`${BASE}/admin/items?q=${encodeURIComponent('Black wallet')}`);
      await submit(A, rowOf(A, 'Black wallet').getByRole('button', { name: /^Hide/ }));
      assert(/Item hidden/.test(await flash(A)), 'no confirmation');
      const walletId = await idOf('Black wallet');
      assert((await L.goto(`${BASE}/items/${walletId}`)).status() === 404, 'a student can still open the hidden wallet');
      await submit(A, rowOf(A, 'Black wallet').getByRole('button', { name: /^Unhide/ }));
      assert((await L.goto(`${BASE}/items/${walletId}`)).status() === 200, 'the wallet is still hidden after Unhide');
      await A.goto(`${BASE}/admin/items`);
      await shoot(A, 'admin-items');
    });
    await step('items: filters narrow by type, status and pending reports', async () => {
      await A.goto(`${BASE}/admin/items`);
      await A.selectOption('#type', 'found');
      await A.selectOption('#status', 'claimed');
      await submit(A, A.locator('main form.filters button[type=submit]'));
      assert(/Toyota car key/.test(await text(A)) && !/Blue backpack/.test(await text(A)), 'type and status filters are wrong');
      await A.goto(`${BASE}/admin/items?visibility=flagged`);
      assert(/Chemistry textbook/.test(await text(A)), 'the item reported by Yousef is not flagged');
    });
    await step('items: the status override, and going back to open rejects the approved claim', async () => {
      await A.goto(`${BASE}/admin/items?q=${encodeURIComponent('Silver ring')}`);
      const ringId = await idOf('Silver ring');
      const before = await sql("SELECT status FROM claims WHERE item_id = ? AND status = 'approved'", [ringId]);
      assert(before.length === 1, 'the demo ring has no approved claim');
      await rowOf(A, 'Silver ring').locator('select[name=status]').selectOption('open');
      await submit(A, rowOf(A, 'Silver ring').getByRole('button', { name: 'Set status' }));
      assert(/approved claim was rejected/.test(await flash(A)), `unexpected message: ${await flash(A)}`);
      assert((await sql('SELECT status FROM items WHERE id = ?', [ringId]))[0].status === 'open', 'the item is not open');
      assert((await sql("SELECT COUNT(*) AS n FROM claims WHERE item_id = ? AND status = 'approved'", [ringId]))[0].n === 0, 'an approved claim is left on an open item');
      await rowOf(A, 'Silver ring').locator('select[name=status]').selectOption('returned');
      await submit(A, rowOf(A, 'Silver ring').getByRole('button', { name: 'Set status' }));
      const ring = (await sql('SELECT status, returned_at FROM items WHERE id = ?', [ringId]))[0];
      assert(ring.status === 'returned' && ring.returned_at, 'returned_at is not set by the override');
    });
    await step('items: delete removes the item, its claims and every photo file', async () => {
      const umbrellaId = await idOf('Folding umbrella');
      const files = [
        ...(await sql('SELECT photo_path AS file FROM items WHERE id = ?', [umbrellaId])),
        ...(await sql('SELECT proof_photo_path AS file FROM claims WHERE item_id = ?', [umbrellaId])),
      ].map((one) => one.file).filter(Boolean);
      assert(files.length >= 2, `expected an item photo and a proof photo, found ${files.length} file(s)`);
      for (const file of files) await fs.access(path.join(UPLOAD_DIR, file));

      await A.goto(`${BASE}/admin/items?q=${encodeURIComponent('Folding umbrella')}`);
      const umbrella = rowOf(A, 'Folding umbrella');
      await umbrella.locator('summary').click();
      await submit(A, umbrella.getByRole('button', { name: 'Delete item' }));
      // the rows and files matter; the message is the one thing a stray request could use up
      assert((await sql('SELECT id FROM items WHERE id = ?', [umbrellaId])).length === 0, 'the item is still in the database');
      assert((await sql('SELECT id FROM claims WHERE item_id = ?', [umbrellaId])).length === 0, 'its claims are still there');
      for (const file of files) {
        const left = await fs.access(path.join(UPLOAD_DIR, file)).then(() => true, () => false);
        assert(!left, `${file} was not deleted from the upload folder`);
      }
    });
    await step('pagination, "Cancel" and "Clear filters" go where they say', async () => {
      await A.goto(`${BASE}/items?status=any`);
      await Promise.all([A.waitForURL(/page=2/), A.getByRole('link', { name: 'Next' }).click()]);
      await Promise.all([A.waitForURL(/page=1/), A.getByRole('link', { name: 'Previous' }).click()]);
      await Promise.all([A.waitForURL(`${BASE}/items`), A.getByRole('link', { name: 'Clear filters' }).click()]);
      await A.goto(`${BASE}/items/new?type=lost`);
      await Promise.all([A.waitForURL(`${BASE}/`), A.getByRole('link', { name: 'Cancel' }).click()]);
    });
    await step('a handover problem: "Manage item" lists that item, "Mark as handled" closes it', async () => {
      await A.goto(`${BASE}/admin/reports`);
      await Promise.all([A.waitForURL(/\/admin\/items\?id=\d+/), rowOf(A, 'Toyota car key').getByRole('link', { name: /Manage item/ }).click()]);
      assert(await A.locator('.admin-row').count() === 1, 'the link does not list just that item');
      await A.goto(`${BASE}/admin/reports`);
      await submit(A, rowOf(A, 'Toyota car key').getByRole('button', { name: /Mark as handled/ }));
      assert(/Marked as handled/.test(await flash(A)), `no confirmation: ${await flash(A)}`);
    });
    await step('reports: see the item, reason and reporter; dismiss one, hide the item of another', async () => {
      await A.goto(`${BASE}/admin/reports`);
      const chem = rowOf(A, 'Chemistry textbook');
      assert(/copy of another post/.test(await chem.innerText()), 'the reason is not shown');
      assert(/Yousef/.test(await chem.innerText()) && /demo4@findit\.local/.test(await chem.innerText()), 'the reporter is not shown to the admin');
      await shoot(A, 'admin-reports');

      await submit(A, chem.getByRole('button', { name: /^Dismiss/ }));
      assert(/Report dismissed/.test(await flash(A)), 'no confirmation');
      assert(await A.locator('.admin-row').filter({ hasText: 'Chemistry textbook' }).count() === 0, 'a dismissed report is still waiting');
      assert((await L.goto(`${BASE}/items/${await idOf('Chemistry textbook')}`)).status() === 200, 'dismissing hid the item');

      // Layla reported the hoodie, and an owner always sees their own item, so Omar checks.
      const hoodieId = await idOf('Yellow hoodie');
      assert((await O.goto(`${BASE}/items/${hoodieId}`)).status() === 200, 'the hoodie is hidden before it was reviewed');
      await A.goto(`${BASE}/admin/reports`);
      await submit(A, rowOf(A, 'Yellow hoodie').getByRole('button', { name: /^Hide item/ }));
      assert(/Item hidden and the report closed/.test(await flash(A)), `no confirmation: ${await flash(A)}`);
      assert((await O.goto(`${BASE}/items/${hoodieId}`)).status() === 404, 'the hoodie is still visible to students');
      assert((await L.goto(`${BASE}/items/${hoodieId}`)).status() === 200, 'the owner can no longer see their own hidden item');
      assert((await sql("SELECT COUNT(*) AS n FROM reports WHERE item_id = ? AND status = 'pending'", [hoodieId]))[0].n === 0, 'a report is still waiting on the hidden item');

      await A.goto(`${BASE}/admin/reports?status=all`);
      assert(/Dismissed/.test(await text(A)) && /Item hidden/.test(await text(A)), 'the history does not show both decisions');
    });
    await step('the log lists what the admin just did, newest first, with the right counts', async () => {
      await A.goto(`${BASE}/admin`);
      const entries = await A.locator('.admin-log-summary').allInnerTexts();
      assert(/Hid "Yellow hoodie" after report/.test(entries[0]), `the newest entry is "${entries[0]}"`);
      for (const expected of [/Dismissed report #\d+ on "Chemistry textbook"/, /Deleted item "Folding umbrella"/, /Changed "Silver ring"/, /Disabled the account of/, /Enabled the account of/, /Unhid item "Black wallet"/]) {
        assert(entries.some((entry) => expected.test(entry)), `no log entry for ${expected}`);
      }
      assert((await sql("SELECT COUNT(*) AS n FROM admin_actions WHERE summary LIKE 'Deleted item%'"))[0].n === 1, 'the delete was logged more than once');
      assert((await stat('Reports waiting')) === (await sql("SELECT COUNT(*) AS n FROM reports WHERE status = 'pending'"))[0].n, 'the waiting count is out of date');
      await shoot(A, 'admin-dashboard');
    });

    // ------------------------------------------------------------ account security
    console.log('Account security');
    const yousefAgain = await login(browser, 'yousef'); // the first session was logged out above
    const YS = yousefAgain.page;
    await step('change password: needs the current one, refuses a weak one, then works', async () => {
      await YS.goto(`${BASE}/profile`);
      const fill = async (current, next) => {
        await YS.fill('#current_password', current);
        await YS.fill('#new_password', next);
        await YS.fill('#confirm_new_password', next);
        await YS.click('form[action="/profile/password"] button[type=submit]');
      };
      await fill('not-my-password', 'brand-new-passphrase-1');
      assert(/current password is not correct/.test(await flash(YS)), 'a wrong current password was accepted');
      await fill(passwords.student, 'password1234');
      assert(/too common/.test(await flash(YS)), 'a common password was accepted');
      await shoot(YS, 'profile-security');
      await fill(passwords.student, 'brand-new-passphrase-1');
      assert(/password was changed/.test(await flash(YS)), 'the change was not confirmed');
      passwords.student = 'brand-new-passphrase-1'; // the other demo students share the old one: they are not affected
    });
    let spareCode; // a recovery code from the first set that stays unused
    await step('two-factor: scan, confirm with a code, save the recovery codes, log in with a code', async () => {
      await YS.goto(`${BASE}/profile/2fa`);
      await YS.fill('#setup_password', passwords.student);
      await YS.click('button:has-text("Set up")');
      const secret = (await YS.locator('code').first().innerText()).trim();
      assert(/^[A-Z2-7]{16,}$/.test(secret), 'no setup key shown');
      assert(await YS.locator('img.qr').count() === 1, 'no QR code shown');
      await shoot(YS, 'two-factor-setup');
      await YS.fill('#code', totpNow(secret));
      await YS.click('button:has-text("Turn on")');
      const codes = await YS.locator('.recovery-codes code').allInnerTexts();
      assert(codes.length === 10, `${codes.length} recovery codes shown`);
      await shoot(YS, 'two-factor-recovery');
      await yousefAgain.context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
      await YS.click('button:has-text("Copy all")');
      assert((await YS.evaluate(() => navigator.clipboard.readText())).split('\n').length === 10, 'Copy all did not copy 10 codes');
      const [download] = await Promise.all([YS.waitForEvent('download'), YS.click('button:has-text("Download as .txt")')]);
      assert(download.suggestedFilename() === 'findit-recovery-codes.txt', `the file is named ${download.suggestedFilename()}`);
      const saved = await fs.readFile(await download.path(), 'utf8');
      assert(saved.includes(`${EMAILS.yousef}@findit.local`) && codes.every((code) => saved.includes(code)), 'the file lacks the email or a code');

      spareCode = codes[1];
      // a fresh browser must now be asked for the code
      const other = await browser.newContext({ viewport: DESKTOP });
      const page = await other.newPage();
      watch(page, 'yousef-2fa');
      await page.goto(`${BASE}/login`);
      await page.fill('#email', `${EMAILS.yousef}@findit.local`);
      await page.fill('#password', passwords.student);
      await Promise.all([page.waitForURL(/\/login\/2fa/), page.click('main form.form button[type=submit]')]);
      await shoot(page, 'login-two-factor');
      await page.fill('#code', codes[0]);
      await Promise.all([page.waitForURL((url) => url.pathname === '/'), page.click('main form.form button[type=submit]')]);
      await other.close();
    });
    await step('new recovery codes replace the old ones, after a code', async () => {
      await YS.goto(`${BASE}/profile/2fa`);
      await YS.fill('#codes_code', spareCode);
      await YS.click('button:has-text("Generate new recovery codes")');
      assert(await YS.locator('.recovery-codes code').count() === 10, 'no new codes shown');
      assert(/old ones no longer work/.test(await flash(YS)), 'no confirmation');
    });
    await step('two-factor can be turned off with the password and a recovery code', async () => {
      const fresh = await YS.locator('.recovery-codes code').first().innerText();
      await YS.goto(`${BASE}/profile/2fa`);
      await YS.fill('#current_password', passwords.student);
      await YS.fill('#code', fresh);
      await YS.click('button:has-text("Turn off two-factor login")');
      assert(/Two-factor login is off/.test(await flash(YS)), `not turned off: ${await flash(YS)}`);
    });
    await step('the admin sees the security log, with failed logins and no passwords', async () => {
      await A.goto(`${BASE}/admin/security`);
      const page = await text(A);
      assert(/Failed login/.test(page) && /Two-factor turned on/.test(page) && /Password changed/.test(page), 'events are missing from the log');
      assert(!page.includes(passwords.student) && !page.includes(passwords.admin), 'a password is in the log');
      await shoot(A, 'admin-security-log');
    });
    // ------------------------------------------------------------ every link, the phone menu, 320px
    console.log('Links and phones');
    const roles = [
      ['visitor', null, ['/', '/login', '/register', '/privacy']],
      ['student', L, ['/', '/items', '/items?status=any', '/items/mine', '/notifications', '/profile', '/profile/2fa', '/privacy', '/items/new?type=lost', '/items/new?type=found']],
      ['admin', A, ['/', '/admin', '/admin/users', '/admin/items', '/admin/reports?status=all', '/admin/security', '/items?status=any']],
    ];
    const guestContext = await browser.newContext();
    const guestPage = await guestContext.newPage();
    for (const [role, page, start] of roles) {
      await step(`${role}: no broken link or picture`, async () => {
        const { count, broken } = await crawl(page || guestPage, start);
        assert(broken.length === 0, `${broken.length} of ${count} are broken: ${broken.slice(0, 5).join('; ')}`);
      });
      await step(`${role}: readable at 320px, no sideways scrolling or wrapped buttons`, async () => {
        const own = (await (page || guestPage).request.get(`${BASE}/items`)).url().endsWith('/login') ? [] : [`/items/${await idOf('Toyota car key')}`, `/items/${await idOf('Black Samsung phone')}`];
        const found = await narrowProblems(page || guestPage, [...start, ...own]);
        assert(found.length === 0, found.join('; '));
      });
    }
    await step('the phone menu: every link and the bell work', async () => {
      await A.setViewportSize(PHONE);
      await A.goto(BASE);
      for (const [name, path_] of [['Browse', '/items'], ['My items', '/items/mine'], ['Report lost', '/items/new'], ['Report found', '/items/new'], ['Admin', '/admin']]) {
        await Promise.all([A.waitForNavigation(), A.locator('.nav-links a', { hasText: name }).click()]);
        assert(new URL(A.url()).pathname === path_, `${name} went to ${A.url()}`);
      }
      await Promise.all([A.waitForNavigation(), A.locator('a.bell').click()]);
      assert(A.url().endsWith('/notifications'), 'the bell does not open notifications');
      await Promise.all([A.waitForNavigation(), A.locator('.brand').click()]);
      await Promise.all([A.waitForNavigation(), A.locator('.site-footer a').click()]);
      assert(A.url().endsWith('/privacy'), 'the footer link does not open the privacy page');
      await A.setViewportSize(DESKTOP);
    });
    await step('keyboard: Tab shows a visible focus outline on every control of the home page', async () => {
      await L.goto(BASE);
      for (let index = 0; index < 14; index += 1) {
        await L.keyboard.press('Tab');
        const visible = await L.evaluate(() => {
          const el = document.activeElement;
          const target = el.closest('.card') || el;
          return getComputedStyle(target).outlineStyle !== 'none' || el.classList.contains('skip-link');
        });
        assert(visible, `no outline on tab stop ${index + 1}`);
      }
    });
    await guestContext.close();
    await adminSession.context.close();

    for (const session of [layla, dana, omar, rana, yousef, yousefAgain]) await session.context.close();
  } finally {
    if (browser) await browser.close();
    server.kill();
    await connection.query("DELETE FROM users WHERE email LIKE 'demo%@findit.local'");
    await connection.end();
    await fs.rm(UPLOAD_DIR, { recursive: true, force: true });
    for (const name of ['bottle', 'wallet', 'proof']) await fs.rm(path.join(os.tmpdir(), `findit-shot-${name}.png`), { force: true });
  }

  console.log(`\n${passed.length} steps passed, ${problems.length} problems.`);
  if (problems.length > 0) {
    console.log(problems.map((problem) => `  - ${problem}`).join('\n'));
    if (/Error|error/.test(serverLog)) console.log(`\nServer log:\n${serverLog.slice(-1500)}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
