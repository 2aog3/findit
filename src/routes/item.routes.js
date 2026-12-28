const express = require('express');
const itemController = require('../controllers/item.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { uploadPhoto } = require('../middleware/upload');
const { uploadLimiter } = require('../config/rate-limit');
const { validate } = require('../middleware/validate');
const { searchSchema, newItemQuery } = require('../validators/item.validator');
const {
  loadItem, requireOwner, requireOwnerOrAdmin, requireOpen,
} = require('../middleware/item');

const router = express.Router();

// ownership is checked before the upload is read
const ownOpenItem = [authorize('item:edit'), loadItem, requireOwner, requireOpen];

router.get('/items', authorize('item:browse'), validate({ query: searchSchema }), itemController.showSearch);
router.get('/items/new', authorize('item:create'), validate({ query: newItemQuery }), itemController.showNew);
router.get('/items/mine', authorize('item:browse'), itemController.showMine);
// multer before CSRF, which needs req.body
router.post('/items', authorize('item:create'), uploadLimiter, uploadPhoto, verifyCsrf, itemController.create);

router.get('/items/:id', authorize('item:browse'), loadItem, itemController.show);
router.get('/items/:id/edit', ownOpenItem, itemController.showEdit);
router.post('/items/:id', ownOpenItem, uploadLimiter, uploadPhoto, verifyCsrf, itemController.update);
router.post('/items/:id/return', authorize('item:edit'), loadItem, requireOwnerOrAdmin, verifyCsrf, itemController.markReturned);
router.post('/items/:id/got-back', authorize('item:edit'), loadItem, requireOwner, verifyCsrf, itemController.gotBack);
router.post('/items/:id/delete', ownOpenItem, verifyCsrf, itemController.remove);

module.exports = router;
