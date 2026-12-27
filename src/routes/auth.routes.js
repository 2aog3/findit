const express = require('express');
const authController = require('../controllers/auth.controller');
const { requireGuest, requireLogin } = require('../middleware/auth');
const { verifyCsrf } = require('../middleware/csrf');
const { loginLimiter, registerLimiter, twoFactorLimiter } = require('../config/rate-limit');
const twoFactorController = require('../controllers/two-factor.controller');

const router = express.Router();

router.get('/register', requireGuest, authController.showRegister);
router.post('/register', registerLimiter, verifyCsrf, requireGuest, authController.register);

router.get('/login', requireGuest, authController.showLogin);
// limiter after the CSRF check, so another site can't use up someone's attempts
router.post('/login', verifyCsrf, requireGuest, loginLimiter, authController.login);

// second step, for accounts with two-factor login. The CSRF check comes first, as on the login form.
router.get('/login/2fa', requireGuest, twoFactorController.showLoginCode);
router.post('/login/2fa', verifyCsrf, requireGuest, twoFactorLimiter, twoFactorController.verifyLoginCode);

router.post('/logout', verifyCsrf, requireLogin, authController.logout);

module.exports = router;
