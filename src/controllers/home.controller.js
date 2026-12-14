const itemModel = require('../models/item.model');

const RECENT_COUNT = 6;

// Logged-in users see recent items; visitors see the landing section.
async function showHome(req, res) {
  if (!req.user) return res.render('home/landing', { title: 'Home' });

  const { items } = await itemModel.search({ status: 'open' }, { limit: RECENT_COUNT });
  return res.render('home/index', { title: 'Home', items });
}

module.exports = { showHome };
