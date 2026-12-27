const express = require('express');
const profileController = require('../controllers/profile.controller');
const { requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { validate } = require('../middleware/validate');
const { profileQuery } = require('../validators/phone.validator');

const router = express.Router();

router.get('/profile', requireLogin, validate({ query: profileQuery }), profileController.show);
router.post('/profile/name', requireLogin, verifyCsrf, profileController.updateName);
router.post('/profile', requireLogin, verifyCsrf, profileController.update);
router.post('/profile/phone/remove', requireLogin, verifyCsrf, profileController.removePhone);

module.exports = router;
