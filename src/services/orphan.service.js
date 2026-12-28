// Photo files that no database row points to, for "npm run photos:orphans". It only reports: nothing is deleted.
const fs = require('fs/promises');
const { UPLOAD_DIR } = require('../config/multer');
const itemModel = require('../models/item.model');
const claimModel = require('../models/claim.model');
const { thumbName } = require('./photo.service');

async function findOrphanPhotos() {
  // the folder is read first: a photo uploaded meanwhile is then not listed by mistake
  const files = await fs.readdir(UPLOAD_DIR).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const itemPhotos = await itemModel.findAllPhotoPaths();
  const used = new Set([...itemPhotos, ...itemPhotos.map(thumbName), ...await claimModel.findAllPhotoPaths()]);
  return files.filter((file) => file !== '.gitkeep' && !used.has(file)).sort();
}

module.exports = { findOrphanPhotos };
