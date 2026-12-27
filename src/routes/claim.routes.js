const express = require('express');
const claimController = require('../controllers/claim.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { loadItem } = require('../middleware/item');
const { loadClaim, requireFinder } = require('../middleware/claim');

const router = express.Router();

router.post('/items/:id/claims', requireLogin, loadItem, verifyCsrf, claimController.create);

// Only the finder decides. The model repeats this check in its WHERE clause.
const decide = [requireLogin, loadClaim, requireFinder, verifyCsrf];
router.post('/claims/:id/approve', ...decide, claimController.approve);
router.post('/claims/:id/reject', ...decide, claimController.reject);

module.exports = router;
