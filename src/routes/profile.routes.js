const express = require('express');
const profileController = require('../controllers/profile.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { profileLimiter, passwordLimiter, twoFactorLimiter } = require('../config/rate-limit');
const twoFactorController = require('../controllers/two-factor.controller');
const { validate } = require('../middleware/validate');
const { profileQuery } = require('../validators/phone.validator');

const router = express.Router();

router.get('/profile', authorize('profile:edit'), validate({ query: profileQuery }), profileController.show);
router.post('/profile/name', authorize('profile:edit'), profileLimiter, verifyCsrf, profileController.updateName);
router.post('/profile', authorize('profile:edit'), profileLimiter, verifyCsrf, profileController.update);
router.post('/profile/phone/remove', authorize('profile:edit'), profileLimiter, verifyCsrf, profileController.removePhone);
router.post('/profile/password', authorize('profile:edit'), passwordLimiter, verifyCsrf, profileController.changePassword);

// two-factor login (required for admins, optional for students)
router.get('/profile/2fa', authorize('profile:edit'), twoFactorController.show);
router.post('/profile/2fa/start', authorize('profile:edit'), passwordLimiter, verifyCsrf, twoFactorController.start);
router.post('/profile/2fa/enable', authorize('profile:edit'), twoFactorLimiter, verifyCsrf, twoFactorController.enable);
router.post('/profile/2fa/codes', authorize('profile:edit'), twoFactorLimiter, verifyCsrf, twoFactorController.regenerate);
router.post('/profile/2fa/disable', authorize('profile:edit'), twoFactorLimiter, verifyCsrf, twoFactorController.disable);

module.exports = router;
