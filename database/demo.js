// Loads demo data into the dev database: npm run db:demo. Safe to run again.
// It adds five students and an admin who can log in (passwords from .env), the items from
// demo-data.js (real photos from seed-data/, which stay on this computer), and the made-up
// story in demo-story.js: items over three months, claims, matches, notifications and reports.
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
const { scoreMatch } = require('../src/services/match.service');
const demoItems = require('./demo-data');
const demoStory = require('./demo-story');
const { illustration, proofIllustration } = require('./demo-art');

const PHOTO_DIR = path.join(__dirname, '../seed-data/whatsapp');

// The students who own the items of demo-data.js, as before (the first four, in this order).
const REAL_OWNERS = 4;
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
async function readPhotos(photoDir, items) {
  const photos = new Map();
  const problems = [];
  for (const { photo } of items) {
    // Some items have no photo.
    if (!photo) continue;
    const buffer = await fs.readFile(path.join(photoDir, photo)).catch(() => null);
    if (!buffer) problems.push(`${photo} is missing`);
    else if (buffer.length > MAX_PHOTO_BYTES) problems.push(`${photo} is over 2 MB`);
    else {
      const cleaned = await cleanPhoto(buffer);
      if (cleaned) photos.set(photo, cleaned);
      else problems.push(`${photo} is not a JPEG, PNG or WebP image`);
    }
  }
  if (problems.length > 0) throw new Error(`Cannot load the photos from ${photoDir}:\n  ${problems.join('\n  ')}`);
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

// Returns how many items were added. `items: []` loads only the made-up story, which is what the
// README screenshots use: no real photo is read.
async function loadDemo(connection, {
  photoDir = PHOTO_DIR, items = demoItems, story = demoStory, passwords = demoPasswords(),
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

    for (const [index, item] of items.entries()) {
      const userId = studentIds[index % REAL_OWNERS];
      const [existing] = await connection.execute(
        'SELECT id FROM items WHERE user_id = ? AND type = ? AND title = ?',
        [userId, item.type, item.title],
      );
      if (existing.length > 0) continue;

      const photoPath = item.photo ? await savePhoto(photos.get(item.photo)) : null;
      if (photoPath) saved.push(photoPath);
      added += 1;
      // created_at follows the item's date, so "newest first" looks natural.
      await connection.execute(
        `INSERT INTO items (user_id, type, title, category, color, campus, building, spot, room,
           event_date, description, photo_path, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [userId, item.type, item.title, item.category, item.color, item.campus,
          item.building, item.spot, item.room, item.event_date, item.description, photoPath, `${item.event_date} 12:00:00`],
      );
    }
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
    const added = await loadDemo(connection);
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

module.exports = { loadDemo, demoPasswords };
