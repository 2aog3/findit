const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const sharp = require('sharp');
const { UPLOAD_DIR } = require('../config/multer');

// A small file can unpack into a huge image (an "image bomb"), so the picture's size is limited too, and so
// is the time spent on it.
const MAX_SIDE = 10_000;
const MAX_PIXELS = 50_000_000;
const TIMEOUT_SECONDS = 10;

const NOT_A_PHOTO = 'The photo must be a JPEG, PNG or WebP image.';
const TOO_LARGE = 'The photo is too large: at most 10,000 pixels on a side and 50 million pixels in total. Resize it and try again.';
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

// reads only the header, so it is cheap even for an enormous picture
async function isTooLarge(buffer) {
  try {
    const { width, height } = await sharp(buffer, { limitInputPixels: false }).metadata();
    return Math.max(width, height) > MAX_SIDE || width * height > MAX_PIXELS;
  } catch {
    return false; // damaged: cleanPhoto refuses it
  }
}

// what to tell the person when cleanPhoto returned null
const photoError = async (buffer) => (detectExtension(buffer) && await isTooLarge(buffer) ? TOO_LARGE : NOT_A_PHOTO);

// Re-encodes the picture so only pixels remain: phone photos carry EXIF (GPS), which sharp drops.
// Every photo becomes a WebP of at most FULL_SIZE, plus a thumbnail.
// Returns null if it is not a readable JPEG, PNG or WebP, or is too large.
async function cleanPhoto(buffer) {
  if (!detectExtension(buffer) || await isTooLarge(buffer)) return null;

  try {
    const image = sharp(buffer, { limitInputPixels: MAX_PIXELS })
      // the rotation lives in EXIF, so apply it before that is lost
      .autoOrient()
      .timeout({ seconds: TIMEOUT_SECONDS });
    const data = await shrink(image, FULL_SIZE).webp({ quality: 80 }).toBuffer();
    const thumb = await shrink(sharp(data), THUMB_SIZE).timeout({ seconds: TIMEOUT_SECONDS }).webp({ quality: 75 }).toBuffer();
    return { data, thumb, extension: 'webp' };
  } catch {
    // damaged, or it took too long
    return null;
  }
}

// takes cleanPhoto output so an untouched upload cannot be saved; the server picks the file name
async function savePhoto({ data, thumb, extension }) {
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${extension}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  try {
    await fs.writeFile(path.join(UPLOAD_DIR, fileName), data);
    if (thumb) await fs.writeFile(path.join(UPLOAD_DIR, thumbName(fileName)), thumb);
  } catch (error) {
    // for example a full disk: leave no half-saved photo behind
    await removePhoto(fileName);
    throw error;
  }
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
  detectExtension, cleanPhoto, photoError, savePhoto, removePhoto, thumbName,
};
