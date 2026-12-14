const express = require('express');
const itemController = require('../controllers/item.controller');

const router = express.Router();

// Mounted before the flash middleware: a page loads its images after itself, and
// an image request must not use up a waiting message.
router.get('/items/:id/photo', itemController.sendPhoto);

module.exports = router;
