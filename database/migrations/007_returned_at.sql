-- When an item was returned, for "returned this month" on the admin dashboard.
ALTER TABLE items ADD COLUMN returned_at TIMESTAMP NULL DEFAULT NULL;

-- The real date was never stored, so the day the item was reported stands in for it.
UPDATE items SET returned_at = created_at WHERE status = 'returned';
