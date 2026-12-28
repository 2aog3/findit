const express = require('express');
const homeController = require('../controllers/home.controller');

const router = express.Router();

router.get('/', homeController.showHome);
router.get('/privacy', homeController.showPrivacy);

module.exports = router;
