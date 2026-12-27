const express = require('express');
const claimController = require('../controllers/claim.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { uploadPhoto } = require('../middleware/upload');
const { claimLimiter, uploadLimiter } = require('../config/rate-limit');
const { loadItem } = require('../middleware/item');
const { loadClaim, requireFinder } = require('../middleware/claim');

const router = express.Router();

// multipart: multer before CSRF (needs req.body); the item loads first, so a hidden one reads nothing
router.post('/items/:id/claims', authorize('claim:create'), claimLimiter, uploadLimiter, loadItem, uploadPhoto, verifyCsrf, claimController.create);

// the model repeats the finder check in its WHERE
const decide = [authorize('claim:decide'), loadClaim, requireFinder, verifyCsrf];
router.post('/claims/:id/approve', ...decide, claimController.approve);
router.post('/claims/:id/reject', ...decide, claimController.reject);

module.exports = router;
