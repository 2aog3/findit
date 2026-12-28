// npm run photos:orphans: lists files in uploads/ that no item or claim in the database (from .env) uses.
// It deletes nothing. Check that .env names the right database before removing any file yourself.
const pool = require('../src/config/db');
const env = require('../src/config/env');
const { UPLOAD_DIR } = require('../src/config/multer');
const { findOrphanPhotos } = require('../src/services/orphan.service');

async function main() {
  const orphans = await findOrphanPhotos();
  orphans.forEach((file) => console.log(file));
  console.log(`${orphans.length} file(s) in ${UPLOAD_DIR} with no row in database "${env.db.database}".`);
}

main()
  .catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => pool.end());
