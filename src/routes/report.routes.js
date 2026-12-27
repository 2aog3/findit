const express = require('express');
const reportController = require('../controllers/report.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { loadItem } = require('../middleware/item');
const { reportLimiter } = require('../config/rate-limit');

const router = express.Router();

// loadItem 404s a hidden item, so it cannot be reported
router.post('/items/:id/report', authorize('report:create'), reportLimiter, loadItem, verifyCsrf, reportController.create);

module.exports = router;
