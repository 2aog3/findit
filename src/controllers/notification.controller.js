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

// Opening one: mark read, go to its item. A POST because it changes data; someone else's is a 404.
async function open(req, res, next) {
  const notification = await notificationModel.markRead(req.valid.params.id, req.user.id);
  if (!notification) return next(Object.assign(new Error('Notification not found'), { status: 404 }));
  // item_id is null once the item is deleted
  return res.redirect(notification.item_id ? `/items/${notification.item_id}` : '/notifications');
}

async function readAll(req, res) {
  await notificationModel.markAllRead(req.user.id);
  req.flash({ success: 'All notifications are marked as read.' });
  res.redirect('/notifications');
}

module.exports = { list, open, readAll, listQuery };
