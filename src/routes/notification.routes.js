const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { validate } = require('../middleware/validate');
const { idParams } = require('../validators/schema');

const router = express.Router();

router.get('/notifications', requireLogin, validate({ query: notificationController.listQuery }), notificationController.list);
router.post('/notifications/read-all', requireLogin, verifyCsrf, notificationController.readAll);
router.post('/notifications/:id/open', requireLogin, validate({ params: idParams }), verifyCsrf, notificationController.open);

module.exports = router;
