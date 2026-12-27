-- Finishes items.campus. Standard SQL, safe to run again if it stopped half way.
-- database/migrate.js first adds the column when it is missing, with the default
-- 'Main Campus', so existing items are on the Main Campus.

-- "Jabal Amman Campus" used to be a building. It is a campus of its own now.
UPDATE items SET
  campus = 'Jabal Amman Campus',
  building = 'Other',
  spot = CASE WHEN spot IN ('Classroom', 'Office', 'Restroom') THEN spot ELSE 'Other' END
WHERE building = 'Jabal Amman Campus';

-- New items must name their campus.
ALTER TABLE items ALTER COLUMN campus DROP DEFAULT;
