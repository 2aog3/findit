-- The unread count runs on every page, and the notification list is newest first.
CREATE INDEX idx_notifications_user_read ON notifications (user_id, is_read, created_at);
