const itemModel = require('../models/item.model');

const RECENT_COUNT = 3;

async function showHome(req, res) {
  if (!req.user) return res.render('home/landing', { title: 'Lost and found at GJU' });

  const [found, lost] = await Promise.all([
    // photos first: a picture helps owners recognise their thing
    itemModel.findRecentOpen('found', RECENT_COUNT, { photosFirst: true }),
    itemModel.findRecentOpen('lost', RECENT_COUNT),
  ]);
  return res.render('home/index', { title: 'Home', found, lost });
}

function showPrivacy(req, res) {
  res.render('privacy', { title: 'Privacy policy' });
}

module.exports = { showHome, showPrivacy };
