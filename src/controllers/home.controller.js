const itemModel = require('../models/item.model');

const RECENT_COUNT = 6;

// users see recent items, visitors the landing section
async function showHome(req, res) {
  if (!req.user) return res.render('home/landing', { title: 'Lost and found at GJU' });

  const { items } = await itemModel.search({ status: 'open' }, { limit: RECENT_COUNT });
  return res.render('home/index', { title: 'Home', items });
}

// public: what is stored, who sees it, how to delete it
function showPrivacy(req, res) {
  res.render('privacy', { title: 'Privacy policy' });
}

module.exports = { showHome, showPrivacy };
