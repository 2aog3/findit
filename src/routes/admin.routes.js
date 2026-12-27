const express = require('express');
const adminController = require('../controllers/admin.controller');
const { requireAdmin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');

const router = express.Router();

// Every address under /admin is for admins only: a visitor is sent to log in, a student gets 403.
router.use(requireAdmin);

router.get('/', adminController.dashboard);

router.get('/users', adminController.showUsers);
router.post('/users/:id/disable', verifyCsrf, adminController.disableUser);
router.post('/users/:id/enable', verifyCsrf, adminController.enableUser);

router.get('/items', adminController.showItems);
router.post('/items/:id/hide', verifyCsrf, adminController.hideItem);
router.post('/items/:id/unhide', verifyCsrf, adminController.unhideItem);
router.post('/items/:id/status', verifyCsrf, adminController.changeStatus);
router.post('/items/:id/delete', verifyCsrf, adminController.deleteItem);

router.get('/reports', adminController.showReports);
router.post('/reports/:id/dismiss', verifyCsrf, adminController.dismissReport);
router.post('/reports/:id/action', verifyCsrf, adminController.actionReport);

module.exports = router;
