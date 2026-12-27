const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { validate } = require('../middleware/validate');
const { idParams } = require('../validators/schema');

const router = express.Router();

router.get('/notifications', authorize('notification:read'), validate({ query: notificationController.listQuery }), notificationController.list);
router.post('/notifications/read-all', authorize('notification:read'), verifyCsrf, notificationController.readAll);
router.post('/notifications/:id/open', authorize('notification:read'), validate({ params: idParams }), verifyCsrf, notificationController.open);

module.exports = router;
