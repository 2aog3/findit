const express = require('express');
const adminController = require('../controllers/admin.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { validate } = require('../middleware/validate');
const { idParams } = require('../validators/schema');
const { z, pageSchema } = require('../validators/schema');
const { userFiltersSchema, itemFiltersSchema, reportFiltersSchema } = require('../validators/admin.validator');

const router = express.Router();

// covers every /admin route, so none can be forgotten
router.use(authorize('admin:access'));

router.get('/', adminController.dashboard);

router.get('/users', validate({ query: userFiltersSchema }), adminController.showUsers);
router.post('/users/:id/disable', validate({ params: idParams }), verifyCsrf, adminController.disableUser);
router.post('/users/:id/enable', validate({ params: idParams }), verifyCsrf, adminController.enableUser);

router.post('/users/:id/reset-2fa', validate({ params: idParams }), verifyCsrf, adminController.resetTwoFactor);

router.get('/items', validate({ query: itemFiltersSchema }), adminController.showItems);
router.post('/items/:id/hide', validate({ params: idParams }), verifyCsrf, adminController.hideItem);
router.post('/items/:id/unhide', validate({ params: idParams }), verifyCsrf, adminController.unhideItem);
router.post('/items/:id/status', validate({ params: idParams }), verifyCsrf, adminController.changeStatus);
router.post('/items/:id/delete', validate({ params: idParams }), verifyCsrf, adminController.deleteItem);

router.get('/reports', validate({ query: reportFiltersSchema }), adminController.showReports);
router.post('/reports/:id/dismiss', validate({ params: idParams }), verifyCsrf, adminController.dismissReport);
router.post('/reports/:id/action', validate({ params: idParams }), verifyCsrf, adminController.actionReport);

router.get('/security', validate({ query: z.object({ page: pageSchema }) }), adminController.showSecurity);

module.exports = router;
