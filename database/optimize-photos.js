// Converts photos saved before WebP and thumbnails (npm run photos:optimize). The originals are copied to
// uploads-backup/<date and time>/ first and each copy is checked, then the database points at the new file and
// the old one is removed. Safe to run again: converted photos are skipped.
const fs = require('fs/promises');
const path = require('path');
const pool = require('../src/config/db');
const { UPLOAD_DIR } = require('../src/config/multer');
const { cleanPhoto, savePhoto, removePhoto, thumbName } = require('../src/services/photo.service');

// table and column names are ours, never user input
const SOURCES = [
  { table: 'items', column: 'photo_path', thumbnail: true },
  { table: 'claims', column: 'proof_photo_path', thumbnail: false },
];

const exists = (file) => fs.access(path.join(UPLOAD_DIR, file)).then(() => true, () => false);

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backup = path.join(__dirname, '../uploads-backup', stamp);
  const todo = [];
  for (const source of SOURCES) {
    const [rows] = await pool.query(`SELECT id, ${source.column} AS file FROM ${source.table} WHERE ${source.column} IS NOT NULL`);
    for (const row of rows) {
      const done = row.file.endsWith('.webp') && (!source.thumbnail || await exists(thumbName(row.file)));
      if (!done) todo.push({ ...source, ...row });
    }
  }
  if (todo.length === 0) return console.log('Nothing to convert.');

  // every original is copied before the first one is touched
  await fs.mkdir(backup, { recursive: true });
  const originals = new Map();
  for (const { file } of todo) {
    const data = await fs.readFile(path.join(UPLOAD_DIR, file)).catch(() => null);
    if (!data) continue;
    await fs.writeFile(path.join(backup, file), data);
    if (!data.equals(await fs.readFile(path.join(backup, file)))) throw new Error(`Backup of ${file} does not match`);
    originals.set(file, data);
  }
  console.log(`Copied ${originals.size} originals to ${backup}`);

  let converted = 0;
  let before = 0;
  let after = 0;
  for (const { table, column, thumbnail, id, file } of todo) {
    const original = originals.get(file);
    const photo = original && await cleanPhoto(original);
    if (!photo) {
      console.log(`Skipped ${table} ${id}: ${original ? 'not a readable picture' : 'file is missing'}`);
      continue;
    }
    const name = await savePhoto(thumbnail ? photo : { ...photo, thumb: null });
    try {
      await pool.execute(`UPDATE ${table} SET ${column} = ? WHERE id = ? AND ${column} = ?`, [name, id, file]);
    } catch (error) {
      await removePhoto(name);
      throw error;
    }
    await removePhoto(file);
    converted += 1;
    before += original.length;
    after += photo.data.length;
  }
  const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  console.log(`Converted ${converted} photos: ${mb(before)} before, ${mb(after)} after (thumbnails not counted).`);
}

main()
  .catch((error) => {
    console.error(`Converting photos failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
