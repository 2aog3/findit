const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { UPLOAD_DIR } = require('../config/multer');

// a small file can unpack into a huge image, so pixels are limited too
const MAX_PIXELS = 50_000_000;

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
// Returns null if it is not a readable JPEG, PNG or WebP.
async function cleanPhoto(buffer) {
  const extension = detectExtension(buffer);
  if (!extension) return null;

  try {
    const data = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      // the rotation lives in EXIF, so apply it before that is lost
      .autoOrient()
      .toFormat(extension === 'jpg' ? 'jpeg' : extension, extension === 'png' ? {} : { quality: 85 })
      .toBuffer();
    return { data, extension };
  } catch {
    // damaged, or too many pixels
    return null;
  }
}

// takes cleanPhoto output so an untouched upload cannot be saved; the server picks the file name
async function savePhoto({ data, extension }) {
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, fileName), data);
  return fileName;
}

// a file that cannot be deleted must not fail the request: the database change already happened
async function removePhoto(fileName) {
  if (!fileName) return;
  try {
    await fs.unlink(path.join(UPLOAD_DIR, path.basename(fileName)));
  } catch (error) {
    if (error.code !== 'ENOENT') console.error(error);
  }
}

module.exports = {
  detectExtension, cleanPhoto, savePhoto, removePhoto,
};
