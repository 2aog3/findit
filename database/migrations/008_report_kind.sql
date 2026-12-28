-- Kind is in the unique key so reporting an open item doesn't block a handover report later. One statement,
-- so the foreign key on item_id never loses its index.
ALTER TABLE reports
  ADD COLUMN kind ENUM('suspicious', 'handover') NOT NULL DEFAULT 'suspicious' AFTER reporter_id,
  ADD UNIQUE KEY uq_reports_item_reporter_kind (item_id, reporter_id, kind),
  DROP INDEX uq_reports_item_reporter;
