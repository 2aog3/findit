const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');

const router = express.Router();

router.get('/notifications', requireLogin, notificationController.list);
router.post('/notifications/read-all', requireLogin, verifyCsrf, notificationController.readAll);
router.post('/notifications/:id/open', requireLogin, verifyCsrf, notificationController.open);

module.exports = router;
