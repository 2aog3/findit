const express = require('express');
const itemController = require('../controllers/item.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { uploadPhoto } = require('../middleware/upload');
const { validate } = require('../middleware/validate');
const { searchSchema, newItemQuery } = require('../validators/item.validator');
const {
  loadItem, requireOwner, requireOwnerOrAdmin, requireOpen,
} = require('../middleware/item');

const router = express.Router();

// Only the owner of an open item may change it. Checked before the upload is read.
const ownOpenItem = [requireLogin, loadItem, requireOwner, requireOpen];

router.get('/items', requireLogin, validate({ query: searchSchema }), itemController.showSearch);
router.get('/items/new', requireLogin, validate({ query: newItemQuery }), itemController.showNew);
router.get('/items/mine', requireLogin, itemController.showMine);
// Multipart forms: multer runs before the CSRF check, which needs req.body.
router.post('/items', requireLogin, uploadPhoto, verifyCsrf, itemController.create);

router.get('/items/:id', requireLogin, loadItem, itemController.show);
router.get('/items/:id/edit', ownOpenItem, itemController.showEdit);
router.post('/items/:id', ownOpenItem, uploadPhoto, verifyCsrf, itemController.update);
router.post('/items/:id/return', requireLogin, loadItem, requireOwnerOrAdmin, verifyCsrf, itemController.markReturned);
router.post('/items/:id/delete', ownOpenItem, verifyCsrf, itemController.remove);

module.exports = router;
