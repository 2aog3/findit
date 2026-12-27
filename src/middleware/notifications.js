const notificationModel = require('../models/notification.model');

// unread count for the navbar bell; after the photo route so a page's images don't each run the query
async function loadUnreadCount(req, res, next) {
  if (req.user) res.locals.unreadCount = await notificationModel.countUnread(req.user.id);
  next();
}

module.exports = { loadUnreadCount };
