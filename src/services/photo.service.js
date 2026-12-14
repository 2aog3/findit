const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { UPLOAD_DIR } = require('../config/multer');

// A small file can unpack into a huge image, so the pixel count is limited too.
const MAX_PIXELS = 50_000_000;

// The first bytes of a file say what it really is. The name and the content type
// sent by the browser can be anything, so neither is trusted.
function detectExtension(buffer) {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') {
    return 'webp';
  }
  return null;
}

// Re-encodes the picture, so that only the pixels are kept. Phone photos carry
// EXIF data such as the GPS position; sharp writes none of it unless asked to.
// Returns null if the file is not a readable JPEG, PNG or WebP image.
async function cleanPhoto(buffer) {
  const extension = detectExtension(buffer);
  if (!extension) return null;

  try {
    const data = await sharp(buffer, { limitInputPixels: MAX_PIXELS })
      // The rotation is stored in the EXIF data, so apply it before that is lost.
      .autoOrient()
      .toFormat(extension === 'jpg' ? 'jpeg' : extension, extension === 'png' ? {} : { quality: 85 })
      .toBuffer();
    return { data, extension };
  } catch {
    // Damaged, or too many pixels.
    return null;
  }
}

// Takes the result of cleanPhoto, so an untouched upload cannot be saved by
// mistake. Returns the new file name: the server picks it, never the user.
async function savePhoto({ data, extension }) {
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, fileName), data);
  return fileName;
}

// A file that cannot be deleted must not fail the request: the database change
// has already happened.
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
