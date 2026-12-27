const notificationModel = require('../models/notification.model');
const { z, pageSchema } = require('../validators/schema');

const listQuery = z.object({ page: pageSchema });

const PER_PAGE = 20;

async function list(req, res) {
  const { page } = req.valid.query;
  const { notifications, total } = await notificationModel.listForUser(req.user.id, {
    limit: PER_PAGE,
    offset: (page - 1) * PER_PAGE,
  });
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  res.render('notifications/index', {
    title: 'Notifications', notifications, page, pages, pageUrl: (number) => `/notifications?page=${number}`,
  });
}

// Clicking a notification: mark it read, then go to its item. It is a POST because it
// changes something. A notification that is not the user's is a 404, as if it did not exist.
async function open(req, res, next) {
  const notification = await notificationModel.markRead(req.valid.params.id, req.user.id);
  if (!notification) return next(Object.assign(new Error('Notification not found'), { status: 404 }));
  // item_id is empty once the item has been deleted.
  return res.redirect(notification.item_id ? `/items/${notification.item_id}` : '/notifications');
}

async function readAll(req, res) {
  await notificationModel.markAllRead(req.user.id);
  req.flash({ success: 'All notifications are marked as read.' });
  res.redirect('/notifications');
}

module.exports = { list, open, readAll, listQuery };
