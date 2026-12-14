const multer = require('multer');
const { upload } = require('../config/multer');

const single = upload.single('photo');

// Reads a multipart form. A broken limit is not thrown: it is noted on the
// request, so the CSRF check still runs and the form can show a message.
function uploadPhoto(req, res, next) {
  single(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      req.uploadError = error.code === 'LIMIT_FILE_SIZE'
        ? 'The photo must be 2 MB or smaller.'
        : 'Attach one photo, using the photo field.';
      return next();
    }
    // Anything else is a malformed request.
    return next(Object.assign(error, { status: 400 }));
  });
}

module.exports = { uploadPhoto };
