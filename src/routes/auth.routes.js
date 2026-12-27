const express = require('express');
const authController = require('../controllers/auth.controller');
const { requireGuest, requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { loginLimiter, registerLimiter } = require('../config/rate-limit');

const router = express.Router();

router.get('/register', requireGuest, authController.showRegister);
router.post('/register', registerLimiter, verifyCsrf, requireGuest, authController.register);

router.get('/login', requireGuest, authController.showLogin);
// The limiter comes after the CSRF check, so another site cannot use up a user's attempts.
router.post('/login', verifyCsrf, requireGuest, loginLimiter, authController.login);

router.post('/logout', verifyCsrf, requireLogin, authController.logout);

module.exports = router;
