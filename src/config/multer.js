const os = require('os');
const path = require('path');
const multer = require('multer');

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

// tests write to a temp folder, never to real photos
const UPLOAD_DIR = process.env.NODE_ENV === 'test'
  ? path.join(os.tmpdir(), 'findit-test-uploads')
  : path.join(__dirname, '../../uploads');

// kept in memory until the CSRF token and fields pass (see services/photo.service.js)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 20, fieldSize: 16 * 1024 },
});

module.exports = { upload, UPLOAD_DIR, MAX_PHOTO_BYTES };
