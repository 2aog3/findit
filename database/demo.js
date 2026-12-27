// Loads demo items into the dev database: npm run db:demo. Safe to run again.
const fs = require('fs/promises');
const path = require('path');
const mysql = require('mysql2/promise');
const env = require('../src/config/env');
const STRICT_MODE = require('../src/config/sql-mode');
const { MAX_PHOTO_BYTES } = require('../src/config/multer');
const { cleanPhoto, savePhoto, removePhoto } = require('../src/services/photo.service');
const demoItems = require('./demo-data');

const PHOTO_DIR = path.join(__dirname, '../seed-data/whatsapp');

// '!' is not a password hash, so nobody can log in as these students.
const DEMO_USERS = [1, 2, 3, 4].map((number) => ({
  first_name: 'Demo',
  last_name: `Student ${number}`,
  email: `demo${number}@findit.local`,
}));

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

async function findOrCreateUser(connection, { first_name: firstName, last_name: lastName, email }) {
  const [rows] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
  if (rows.length > 0) return rows[0].id;
  const [result] = await connection.execute(
    "INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, '!')",
    [firstName, lastName, email],
  );
  return result.insertId;
}

// Returns how many items were added.
async function loadDemo(connection, { photoDir = PHOTO_DIR, items = demoItems } = {}) {
  const photos = await readPhotos(photoDir, items);
  const saved = [];
  let added = 0;

  await connection.beginTransaction();
  try {
    // The sample student that seed.sql used to create, with its items without photos.
    await connection.execute("DELETE FROM users WHERE email = 'demo@findit.local' AND password_hash = '!'");

    const userIds = [];
    for (const user of DEMO_USERS) userIds.push(await findOrCreateUser(connection, user));

    for (const [index, item] of items.entries()) {
      const userId = userIds[index % userIds.length];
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

module.exports = { loadDemo, DEMO_USERS };
