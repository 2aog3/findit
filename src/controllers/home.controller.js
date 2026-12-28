const itemModel = require('../models/item.model');

// one row of cards on a wide screen
const RECENT_COUNT = 3;

// users see recent items, visitors the landing section
async function showHome(req, res) {
  if (!req.user) return res.render('home/landing', { title: 'Lost and found at GJU' });

  const [found, lost] = await Promise.all([
    // a picture helps an owner recognise their thing, so found items with one come first
    itemModel.findRecentOpen('found', RECENT_COUNT, { photosFirst: true }),
    itemModel.findRecentOpen('lost', RECENT_COUNT),
  ]);
  return res.render('home/index', { title: 'Home', found, lost });
}

// public: what is stored, who sees it, how to delete it
function showPrivacy(req, res) {
  res.render('privacy', { title: 'Privacy policy' });
}

module.exports = { showHome, showPrivacy };
