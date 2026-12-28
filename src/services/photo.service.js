const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { UPLOAD_DIR } = require('../config/multer');

// a small file can unpack into a huge image, so pixels are limited too
const MAX_PIXELS = 50_000_000;
// longest side in pixels of the stored picture and of the small one cards show
const FULL_SIZE = 1600;
const THUMB_SIZE = 480;

const shrink = (image, side) => image.resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true });

// the small picture sits beside the full one, so no database column is needed
const thumbName = (fileName) => fileName.replace(/\.\w+$/, '.thumb.webp');

// the first bytes say what a file is; the name and content type from the browser can be anything
function detectExtension(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

// Re-encodes the picture so only pixels remain: phone photos carry EXIF (GPS), which sharp drops.
// Every photo becomes a WebP of at most FULL_SIZE, plus a thumbnail.
// Returns null if it is not a readable JPEG, PNG or WebP.
async function cleanPhoto(buffer) {
  if (!detectExtension(buffer)) return null;

  try {
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS })
      // the rotation lives in EXIF, so apply it before that is lost
      .autoOrient();
    const data = await shrink(image, FULL_SIZE).webp({ quality: 80 }).toBuffer();
    const thumb = await shrink(sharp(data), THUMB_SIZE).webp({ quality: 75 }).toBuffer();
    return { data, thumb, extension: 'webp' };
  } catch {
    // damaged, or too many pixels
    return null;
  }
}

// takes cleanPhoto output so an untouched upload cannot be saved; the server picks the file name
async function savePhoto({ data, thumb, extension }) {
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, fileName), data);
  if (thumb) await fs.writeFile(path.join(UPLOAD_DIR, thumbName(fileName)), thumb);
  return fileName;
}

// a file that cannot be deleted must not fail the request: the database change already happened
async function removePhoto(fileName) {
  if (!fileName) return;
  const name = path.basename(fileName);
  await Promise.all([name, thumbName(name)].map(async (file) => {
    try {
      await fs.unlink(path.join(UPLOAD_DIR, file));
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(error);
    }
  }));
}

module.exports = {
  detectExtension, cleanPhoto, savePhoto, removePhoto, thumbName,
};
