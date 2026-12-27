const express = require('express');
const itemController = require('../controllers/item.controller');
const claimController = require('../controllers/claim.controller');
const { validate } = require('../middleware/validate');
const { idParams } = require('../validators/schema');

const router = express.Router();

// before flash, so an image request doesn't use up a waiting message
const idInAddress = validate({ params: idParams });
router.get('/items/:id/photo', idInAddress, itemController.sendPhoto);
router.get('/claims/:id/photo', idInAddress, claimController.sendProofPhoto);

module.exports = router;
