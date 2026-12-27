-- Finishes items.campus; safe to rerun if it stopped half way. migrate.js adds the column first (default 'Main Campus').

-- "Jabal Amman Campus" used to be a building, now it is a campus
UPDATE items SET
  campus = 'Jabal Amman Campus',
  building = 'Other',
  spot = CASE WHEN spot IN ('Classroom', 'Office', 'Restroom') THEN spot ELSE 'Other' END
WHERE building = 'Jabal Amman Campus';

-- new items must name their campus
ALTER TABLE items ALTER COLUMN campus DROP DEFAULT;
