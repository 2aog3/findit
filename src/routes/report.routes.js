const express = require('express');
const reportController = require('../controllers/report.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { loadItem } = require('../middleware/item');
const { reportLimiter } = require('../config/rate-limit');

const router = express.Router();

// loadItem answers 404 for an item the user cannot see, so a hidden item cannot be reported.
router.post('/items/:id/report', authorize('report:create'), reportLimiter, loadItem, verifyCsrf, reportController.create);

module.exports = router;
