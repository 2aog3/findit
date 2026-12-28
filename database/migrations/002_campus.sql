-- safe to rerun if it stopped half way

UPDATE items SET
  campus = 'Jabal Amman Campus',
  building = 'Other',
  spot = CASE WHEN spot IN ('Classroom', 'Office', 'Restroom') THEN spot ELSE 'Other' END
WHERE building = 'Jabal Amman Campus';

-- the default was only for old rows; new items must name their campus
ALTER TABLE items ALTER COLUMN campus DROP DEFAULT;
