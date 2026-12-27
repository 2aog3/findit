const notificationModel = require('../models/notification.model');

// Puts the number of unread notifications where the navbar can show it. Mounted after the
// photo route, so a page's images do not each run this query.
async function loadUnreadCount(req, res, next) {
  if (req.user) res.locals.unreadCount = await notificationModel.countUnread(req.user.id);
  next();
}

module.exports = { loadUnreadCount };
