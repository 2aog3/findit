-- Adds items.campus. MariaDB syntax; safe to finish if it stopped half way.
-- Existing items are on the Main Campus.
ALTER TABLE items
  ADD COLUMN IF NOT EXISTS campus VARCHAR(30) NOT NULL DEFAULT 'Main Campus' AFTER color;

-- "Jabal Amman Campus" used to be a building. It is a campus of its own now.
UPDATE items SET
  campus = 'Jabal Amman Campus',
  building = 'Other',
  spot = CASE WHEN spot IN ('Classroom', 'Office', 'Restroom') THEN spot ELSE 'Other' END
WHERE building = 'Jabal Amman Campus';

-- New items must name their campus.
ALTER TABLE items ALTER COLUMN campus DROP DEFAULT;
