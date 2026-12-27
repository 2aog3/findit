-- serves the unread count (every page) and the newest-first list
CREATE INDEX idx_notifications_user_read ON notifications (user_id, is_read, created_at);
