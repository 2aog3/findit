const express = require('express');
const claimController = require('../controllers/claim.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { uploadPhoto } = require('../middleware/upload');
const { loadItem } = require('../middleware/item');
const { loadClaim, requireFinder } = require('../middleware/claim');

const router = express.Router();

// Multipart form (optional proof photo): multer runs before the CSRF check, which needs
// req.body. The item is loaded first, so nothing is read for an item the user cannot see.
router.post('/items/:id/claims', requireLogin, loadItem, uploadPhoto, verifyCsrf, claimController.create);

// Only the finder decides. The model repeats this check in its WHERE clause.
const decide = [requireLogin, loadClaim, requireFinder, verifyCsrf];
router.post('/claims/:id/approve', ...decide, claimController.approve);
router.post('/claims/:id/reject', ...decide, claimController.reject);

module.exports = router;
