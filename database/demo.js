// Loads demo data into the dev database: npm run db:demo. Safe to run again.
// It adds five students and an admin who can log in (passwords from .env) and the items from
// demo-data.js: real reports from the GJU lost & found group, rewritten without names, with
// the real photos from seed-data/ (which stay on this computer). A returned item gets an
// approved claim, and every pair of matching items notifies the owner of the older one.
// The made-up story in demo-story.js (illustrated items, claims, reports) is for the public
// README screenshots, which run on the test database; the dev command first removes it.
const fs = require('fs/promises');
const path = require('path');
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');
const env = require('../src/config/env');
const STRICT_MODE = require('../src/config/sql-mode');
const { BCRYPT_COST } = require('../src/config/security');
const { MAX_PHOTO_BYTES } = require('../src/config/multer');
const { cleanPhoto, savePhoto, removePhoto } = require('../src/services/photo.service');
const { messages } = require('../src/services/notification.service');
const { scoreMatch, rankMatches } = require('../src/services/match.service');
const MATCH = require('../src/config/matching');
const demoItems = require('./demo-data');
const demoStory = require('./demo-story');
const { illustration, proofIllustration } = require('./demo-art');

// The photos named in demo-data.js are looked for in these folders, in this order.
const PHOTO_DIRS = [path.join(__dirname, '../seed-data/whatsapp'), path.join(__dirname, '../seed-data/whatsapp-full')];

// Notifications of the last week are unread, older ones are read.
const UNREAD_DAYS = 7;

// Demo accounts are normal accounts: the passwords come from .env and are never in the code.
function demoPasswords() {
  const { DEMO_STUDENT_PASSWORD: student, DEMO_ADMIN_PASSWORD: admin } = process.env;
  if (!student || !admin) {
    throw new Error('Set DEMO_STUDENT_PASSWORD and DEMO_ADMIN_PASSWORD in .env (see .env.example)');
  }
  return { student, admin };
}

// Reads every photo before anything is changed, so a missing file stops the run.
async function readPhotos(photoDirs, items) {
  const photos = new Map();
  const problems = [];
  for (const { photo } of items) {
    // Some items have no photo, and two items may share one.
    if (!photo || photos.has(photo)) continue;
    let buffer = null;
    for (const dir of [].concat(photoDirs)) {
      // A photo may be given as its number in the export ("3006"): the file is the one whose
      // name starts with 0000 and that number. A full file name works too.
      const name = /^\d{4}$/.test(photo)
        ? (await fs.readdir(dir).catch(() => [])).find((file) => file.startsWith(`0000${photo}-`))
        : photo;
      if (name) buffer = buffer || await fs.readFile(path.join(dir, name)).catch(() => null);
    }
    if (!buffer) problems.push(`${photo} is missing`);
    else if (buffer.length > MAX_PHOTO_BYTES) problems.push(`${photo} is over 2 MB`);
    else {
      const cleaned = await cleanPhoto(buffer);
      if (cleaned) photos.set(photo, cleaned);
      else problems.push(`${photo} is not a JPEG, PNG or WebP image`);
    }
  }
  if (problems.length > 0) throw new Error(`Cannot load the photos from ${[].concat(photoDirs).join(' or ')}:\n  ${problems.join('\n  ')}`);
  return photos;
}

// Creates the account, or brings an older one (made when these students could not log in) up to
// date: name, number, role and password.
async function upsertUser(connection, user, role, passwordHash) {
  await connection.execute(
    `INSERT INTO users (first_name, last_name, email, password_hash, role, phone, is_active)
     VALUES (?, ?, ?, ?, ?, ?, TRUE)
     ON DUPLICATE KEY UPDATE first_name = VALUES(first_name), last_name = VALUES(last_name),
       password_hash = VALUES(password_hash), role = VALUES(role), phone = VALUES(phone), is_active = TRUE`,
    [user.first_name, user.last_name, user.email, passwordHash, role, user.phone || null],
  );
  const [[row]] = await connection.execute('SELECT id FROM users WHERE email = ?', [user.email]);
  return row.id;
}

// A date `ago` days before today as YYYY-MM-DD, and a clock time that varies a little per item.
function dayString(today, ago) {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago);
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
const clock = (seed) => `${String(8 + (seed % 10)).padStart(2, '0')}:${String((seed * 7) % 60).padStart(2, '0')}:00`;
const seedOf = (text) => [...text].reduce((sum, char) => sum + char.charCodeAt(0), 0);

// Saves a generated picture the same way an upload is saved: re-encoded, with a random name.
async function saveArt(png, saved) {
  const photoPath = await savePhoto(await cleanPhoto(png));
  saved.push(photoPath);
  return photoPath;
}

// Items, claims, notifications and reports of demo-story.js. `studentIds` is by student number.
// Only items that are new in this run get their claims, notifications and reports, so running
// the loader again adds nothing. Returns how many items were added.
async function loadStory(connection, story, studentIds, today, saved, adminId) {
  const fresh = new Map();

  for (const entry of story.items) {
    const ownerId = studentIds[entry.owner];
    const [existing] = await connection.execute(
      'SELECT id FROM items WHERE user_id = ? AND type = ? AND title = ?',
      [ownerId, entry.type, entry.title],
    );
    if (existing.length > 0) continue;

    const date = dayString(today, entry.ago);
    const photoPath = story.withoutPhoto.includes(entry.key) ? null : await saveArt(await illustration(entry), saved);
    const [result] = await connection.execute(
      `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, room,
         event_date, description, photo_path, status, returned_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ownerId, entry.type, entry.title, entry.category, entry.color, entry.campus, entry.building,
        entry.spot, entry.room, date, entry.description, photoPath, entry.status,
        // Handed back some days ago, spread over the last month so that "returned this month"
        // is never zero on the dashboard.
        entry.status === 'returned' ? `${dayString(today, Math.min(entry.ago - 3, 3 + (seedOf(entry.key) % 25)))} ${clock(seedOf(entry.key) + 5)}` : null,
        `${date} ${clock(seedOf(entry.key))}`],
    );
    fresh.set(entry.key, { ...entry, id: result.insertId, user_id: ownerId, event_date: date });
  }

  const notifications = [];
  const notify = (userId, itemId, type, message, ago, seed) => notifications.push([
    userId, itemId, type, message, ago > UNREAD_DAYS, `${dayString(today, ago)} ${clock(seed)}`,
  ]);

  for (const entry of story.claims) {
    const target = fresh.get(entry.item);
    if (!target) continue;
    const claimantId = studentIds[entry.by];
    const claimAgo = Math.max(target.ago - entry.after, 1);
    const decidedAgo = Math.max(claimAgo - 1, 0);
    const seed = seedOf(entry.item + entry.by);
    const proofPhoto = entry.photo ? await saveArt(await proofIllustration(entry.photo), saved) : null;
    const decided = entry.status === 'pending' ? null : `${dayString(today, decidedAgo)} ${clock(seed + 3)}`;
    await connection.execute(
      `INSERT INTO claims (item_id, claimant_id, proof, proof_photo_path, status, decided_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [target.id, claimantId, entry.proof, proofPhoto, entry.status, decided, `${dayString(today, claimAgo)} ${clock(seed)}`],
    );

    const claimant = story.students[entry.by];
    notify(target.user_id, target.id, 'new_claim',
      messages.newClaim(`${claimant.first_name} ${claimant.last_name}`, target.title), claimAgo, seed);
    if (entry.status === 'approved') notify(claimantId, target.id, 'claim_approved', messages.claimApproved(target.title), decidedAgo, seed + 1);
    if (entry.status === 'rejected') notify(claimantId, target.id, 'claim_rejected', messages.claimRejected(target.title), decidedAgo, seed + 2);
  }

  // The owner of the older report hears about the newer one, as on the real site.
  for (const [lostKey, foundKey] of story.pairs) {
    const lost = fresh.get(lostKey);
    const found = fresh.get(foundKey);
    if (!lost || !found) continue;
    const [older, newer] = lost.ago >= found.ago ? [lost, found] : [found, lost];
    const { score } = scoreMatch(lost, found);
    notify(older.user_id, newer.id, 'match', messages.match(newer, older, score), newer.ago, seedOf(newer.key));
  }

  for (const entry of story.reports) {
    const target = fresh.get(entry.item);
    if (!target) continue;
    const reportAgo = Math.max(target.ago - entry.after, 1);
    const [report] = await connection.execute(
      'INSERT INTO reports (item_id, reporter_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?)',
      [target.id, studentIds[entry.by], entry.reason, entry.status, `${dayString(today, reportAgo)} ${clock(seedOf(entry.reason))}`],
    );
    // An actioned report is one the admin acted on: the item is hidden from everyone else.
    if (entry.status === 'actioned') await connection.execute('UPDATE items SET is_hidden = TRUE WHERE id = ?', [target.id]);

    // A reviewed report is something the demo admin did, so it is in the admin log, worded as the
    // admin service words it. The review came a day after the report.
    if (entry.status !== 'pending') {
      const summary = entry.status === 'dismissed'
        ? `Dismissed report #${report.insertId} on "${target.title}"`
        : `Hid "${target.title}" after report #${report.insertId}`;
      await connection.execute(
        'INSERT INTO admin_actions (admin_id, action, target_type, target_id, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [adminId, entry.status === 'dismissed' ? 'dismiss_report' : 'action_report', 'report', report.insertId, summary,
          `${dayString(today, Math.max(reportAgo - 1, 0))} ${clock(seedOf(entry.reason) + 4)}`],
      );
    }
  }

  if (notifications.length > 0) {
    await connection.query(
      'INSERT INTO notifications (user_id, item_id, type, message, is_read, created_at) VALUES ?',
      [notifications.map(([userId, itemId, type, message, isRead, createdAt]) => [userId, itemId, type, message, isRead, createdAt])],
    );
  }
  return fresh.size;
}

// The items of demo-data.js, spread over the students in order. An item that is already in the
// database (same type and title on a demo account) is left alone, so the loader can run again,
// and a new item is added at the end of the list without moving any other. `returned: true`
// means the real post showed that the item was handed back: a found item then gets an approved
// claim from the next student (and the two notifications that go with it), a lost one is only
// marked returned. Returns how many items were added.
async function loadRealItems(connection, items, photos, studentIds, story, today, saved) {
  const notifications = [];
  let added = 0;
  const clockOf = (text) => clock(seedOf(text));

  for (const [index, item] of items.entries()) {
    const [existing] = await connection.execute(
      `SELECT items.id FROM items JOIN users ON users.id = items.user_id
       WHERE users.email LIKE 'demo%@findit.local' AND items.type = ? AND items.title = ?`,
      [item.type, item.title],
    );
    if (existing.length > 0) continue;

    const ownerId = studentIds[index % studentIds.length];
    const claimantIndex = (index + 1) % studentIds.length;
    const photoPath = item.photo ? await savePhoto(photos.get(item.photo)) : null;
    if (photoPath) saved.push(photoPath);
    const handedBack = Boolean(item.returned);
    // Handed back two days after it was reported, but never in the future.
    const returnedOn = handedBack ? dayString(today, Math.max(0, Math.round((today - new Date(`${item.event_date}T12:00:00`)) / 86_400_000) - 2)) : null;
    const [result] = await connection.execute(
      `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, room,
         event_date, description, photo_path, status, returned_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [ownerId, item.type, item.title, item.category, item.color, item.campus, item.building,
        item.spot, item.room, item.event_date, item.description, photoPath,
        handedBack ? 'returned' : 'open', handedBack ? `${returnedOn} ${clockOf(item.title)}` : null,
        // created_at follows the item's date, so "newest first" looks natural.
        `${item.event_date} ${clockOf(item.title)}`],
    );
    added += 1;

    if (handedBack && item.type === 'found') {
      const claimantId = studentIds[claimantIndex];
      const claimant = story.students[claimantIndex];
      const decided = `${returnedOn} ${clockOf(item.title)}`;
      await connection.execute(
        `INSERT INTO claims (item_id, claimant_id, proof, status, decided_at, created_at)
         VALUES (?, ?, ?, 'approved', ?, ?)`,
        [result.insertId, claimantId, item.proof || `It is mine. I can describe it and say where I left it: ${item.title.toLowerCase()}.`,
          decided, `${item.event_date} ${clockOf(`${item.title}claim`)}`],
      );
      const ago = Math.max(0, Math.round((today - new Date(`${item.event_date}T12:00:00`)) / 86_400_000) - 1);
      const when = `${item.event_date} ${clockOf(`${item.title}claim`)}`;
      notifications.push([ownerId, result.insertId, 'new_claim', messages.newClaim(`${claimant.first_name} ${claimant.last_name}`, item.title), ago > UNREAD_DAYS, when]);
      notifications.push([claimantId, result.insertId, 'claim_approved', messages.claimApproved(item.title), ago > UNREAD_DAYS, decided]);
    }
  }

  if (notifications.length > 0) {
    await connection.query(
      'INSERT INTO notifications (user_id, item_id, type, message, is_read, created_at) VALUES ?',
      [notifications],
    );
  }
  await notifyRealMatches(connection, items, today);
  return added;
}

// When a new item matches an older one of the other type, the older one's owner is told, as on
// the real site. Done here for the whole list, oldest first, using the same scoring (60 or more)
// and candidate rules as the site. A notification that is already there is not made again.
async function notifyRealMatches(connection, items, today) {
  const rows = [];
  for (const item of items) {
    const [found] = await connection.execute(
      `SELECT items.id, items.user_id, items.type, items.title, items.category, items.color, items.campus,
              items.building, items.room, items.event_date, items.status, items.is_hidden, items.created_at
       FROM items JOIN users ON users.id = items.user_id
       WHERE users.email LIKE 'demo%@findit.local' AND items.type = ? AND items.title = ?`,
      [item.type, item.title],
    );
    if (found[0]) rows.push(found[0]);
  }
  // Dates are plain strings in the loader's connection, but a Date here would break the scoring.
  const dateOf = (row) => (row.event_date instanceof Date ? dayString(row.event_date, 0) : String(row.event_date));
  const real = rows.map((row) => ({ ...row, event_date: dateOf(row) }))
    .sort((x, y) => (x.event_date < y.event_date ? -1 : x.event_date > y.event_date ? 1 : x.id - y.id));

  const toInsert = [];
  for (const [position, newer] of real.entries()) {
    const older = real.slice(0, position);
    for (const match of rankMatches(newer, older, MATCH.maxCandidates)) {
      const message = messages.match(newer, match.item, match.score);
      const [already] = await connection.execute(
        "SELECT id FROM notifications WHERE user_id = ? AND item_id = ? AND type = 'match'",
        [match.item.user_id, newer.id],
      );
      if (already.length > 0) continue;
      const ago = Math.round((today - new Date(`${newer.event_date}T12:00:00`)) / 86_400_000);
      toInsert.push([match.item.user_id, newer.id, 'match', message, ago > UNREAD_DAYS, `${newer.event_date} ${clock(seedOf(newer.title))}`]);
    }
  }
  if (toInsert.length > 0) {
    await connection.query(
      'INSERT INTO notifications (user_id, item_id, type, message, is_read, created_at) VALUES ?',
      [toInsert],
    );
  }
}

// Removes every item that belongs to a demo student, with its claims, reports, notifications,
// log entries and photo files: the made-up illustrated items of earlier loads, and the real ones
// before they are loaded again from demo-data.js, so a re-run gives the same result. Only the
// demo accounts' items are touched. Returns how many items were removed.
async function removeDemoItems(connection) {
  const [rows] = await connection.execute(
    `SELECT items.id, items.photo_path FROM items JOIN users ON users.id = items.user_id
     WHERE users.email LIKE 'demo%@findit.local'`,
  );
  if (rows.length === 0) return 0;
  const ids = rows.map((row) => row.id);
  const files = rows.map((row) => row.photo_path).filter(Boolean);

  await connection.beginTransaction();
  try {
    const [claimFiles] = await connection.query(
      'SELECT proof_photo_path FROM claims WHERE item_id IN (?) AND proof_photo_path IS NOT NULL', [ids],
    );
    files.push(...claimFiles.map((row) => row.proof_photo_path));
    const [reports] = await connection.query('SELECT id FROM reports WHERE item_id IN (?)', [ids]);
    await connection.query('DELETE FROM notifications WHERE item_id IN (?)', [ids]);
    await connection.query("DELETE FROM admin_actions WHERE target_type = 'item' AND target_id IN (?)", [ids]);
    if (reports.length > 0) {
      await connection.query("DELETE FROM admin_actions WHERE target_type = 'report' AND target_id IN (?)", [reports.map((row) => row.id)]);
    }
    // Claims and reports go with the items (foreign keys).
    await connection.query('DELETE FROM items WHERE id IN (?)', [ids]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  }
  await Promise.all(files.map(removePhoto));
  return ids.length;
}

// What the dev database gets: the students and the admin, and nothing of the made-up story.
const realOnlyStory = {
  ...demoStory, items: [], claims: [], pairs: [], reports: [], withoutPhoto: [],
};

// Returns how many items were added. `items: []` loads only the made-up story, which is what the
// README screenshots use: no real photo is read.
async function loadDemo(connection, {
  photoDir = PHOTO_DIRS, items = demoItems, story = demoStory, passwords = demoPasswords(),
  today = new Date(),
} = {}) {
  const photos = await readPhotos(photoDir, items);
  const saved = [];
  let added = 0;

  await connection.beginTransaction();
  try {
    // The sample student that seed.sql used to create, with its items without photos.
    await connection.execute("DELETE FROM users WHERE email = 'demo@findit.local' AND password_hash = '!'");

    const studentHash = await bcrypt.hash(passwords.student, BCRYPT_COST);
    const studentIds = [];
    for (const student of story.students) studentIds.push(await upsertUser(connection, student, 'student', studentHash));
    const adminId = await upsertUser(connection, story.admin, 'admin', await bcrypt.hash(passwords.admin, BCRYPT_COST));

    added += await loadRealItems(connection, items, photos, studentIds, story, today, saved);
    added += await loadStory(connection, story, studentIds, today, saved, adminId);
    await connection.commit();
    return added;
  } catch (error) {
    await connection.rollback();
    await Promise.all(saved.map(removePhoto));
    throw error;
  }
}

async function main() {
  if (['test', 'production'].includes(process.env.NODE_ENV)) {
    throw new Error('Demo data is for the dev database only.');
  }
  const connection = await mysql.createConnection(env.db);
  try {
    await connection.query(STRICT_MODE);
    const removed = await removeDemoItems(connection);
    if (removed > 0) console.log(`Cleared ${removed} earlier demo items from ${env.db.database}.`);
    const added = await loadDemo(connection, { story: realOnlyStory });
    console.log(`Demo data loaded into ${env.db.database}: ${added} items added.`);
    console.log('Log in as demo1@findit.local to demo5@findit.local, or demo.admin@findit.local.');
    console.log('The passwords are DEMO_STUDENT_PASSWORD and DEMO_ADMIN_PASSWORD in .env.');
  } finally {
    await connection.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Demo data failed: ${error.message || error.code}`);
    process.exitCode = 1;
  });
}

module.exports = {
  loadDemo, demoPasswords, removeDemoItems, realOnlyStory,
};
