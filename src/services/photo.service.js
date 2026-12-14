const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { UPLOAD_DIR } = require('../config/multer');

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

// Returns the new file name. The server picks it, never the user.
async function savePhoto(buffer) {
  const fileName = `${crypto.randomBytes(16).toString('hex')}.${detectExtension(buffer)}`;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, fileName), buffer);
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

module.exports = { detectExtension, savePhoto, removePhoto };
