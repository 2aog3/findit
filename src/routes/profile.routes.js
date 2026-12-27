const express = require('express');
const profileController = require('../controllers/profile.controller');
const { authorize } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { validate } = require('../middleware/validate');
const { profileQuery } = require('../validators/phone.validator');

const router = express.Router();

router.get('/profile', authorize('profile:edit'), validate({ query: profileQuery }), profileController.show);
router.post('/profile/name', authorize('profile:edit'), verifyCsrf, profileController.updateName);
router.post('/profile', authorize('profile:edit'), verifyCsrf, profileController.update);
router.post('/profile/phone/remove', authorize('profile:edit'), verifyCsrf, profileController.removePhone);

module.exports = router;
