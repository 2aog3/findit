const express = require('express');
const itemController = require('../controllers/item.controller');
const claimController = require('../controllers/claim.controller');

const router = express.Router();

// Mounted before the flash middleware: a page loads its images after itself, and
// an image request must not use up a waiting message.
router.get('/items/:id/photo', itemController.sendPhoto);
router.get('/claims/:id/photo', claimController.sendProofPhoto);

module.exports = router;
