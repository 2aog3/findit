const express = require('express');
const itemController = require('../controllers/item.controller');
const claimController = require('../controllers/claim.controller');
const { validate } = require('../middleware/validate');
const { idParams } = require('../validators/schema');
const { photoLimiter } = require('../config/rate-limit');
const { blockUnprotectedAdmin } = require('../middleware/auth');

const router = express.Router();

// before flash, so an image request doesn't use up a waiting message
const idInAddress = validate({ params: idParams });
router.get('/items/:id/photo', photoLimiter, blockUnprotectedAdmin, idInAddress, itemController.sendPhoto);
router.get('/claims/:id/photo', photoLimiter, blockUnprotectedAdmin, idInAddress, claimController.sendProofPhoto);

module.exports = router;
