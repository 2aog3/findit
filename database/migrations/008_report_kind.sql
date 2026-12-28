-- "suspicious" reports on open items, "handover" problems from the approved claimant of a claimed one.
-- One report per person per item and kind, so reporting while open does not block a handover problem later.
-- One statement: the new key starts with item_id, so the foreign key keeps an index while the old one goes.
ALTER TABLE reports
  ADD COLUMN kind ENUM('suspicious', 'handover') NOT NULL DEFAULT 'suspicious' AFTER reporter_id,
  ADD UNIQUE KEY uq_reports_item_reporter_kind (item_id, reporter_id, kind),
  DROP INDEX uq_reports_item_reporter;
