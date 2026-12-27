const express = require('express');
const profileController = require('../controllers/profile.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');

const router = express.Router();

router.get('/profile', requireLogin, profileController.show);
router.post('/profile/name', requireLogin, verifyCsrf, profileController.updateName);
router.post('/profile', requireLogin, verifyCsrf, profileController.update);
router.post('/profile/phone/remove', requireLogin, verifyCsrf, profileController.removePhone);

module.exports = router;
