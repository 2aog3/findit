-- Splits items.location into building, spot and room (GJU campus locations).
-- Standard SQL, so it runs on MySQL and MariaDB. database/migrate.js runs this only while
-- "location" exists, and first adds the three new columns that are not there yet
-- (ADD COLUMN IF NOT EXISTS is MariaDB-only, so the check is done in JavaScript).

UPDATE items SET
  building = CASE location
    WHEN 'Library' THEN 'Building L'
    WHEN 'Sports Center' THEN 'Sports Hall'
    WHEN 'Main Gate' THEN 'Campus Gates'
    ELSE 'Other'
  END,
  spot = CASE location
    WHEN 'Library' THEN 'Library hall'
    WHEN 'Cafeteria' THEN 'Cafeteria'
    WHEN 'Lecture Halls' THEN 'Classroom'
    WHEN 'Labs' THEN 'Lab'
    WHEN 'Parking' THEN 'Parking'
    WHEN 'Main Gate' THEN 'Outdoor / yard'
    ELSE 'Other'
  END;

ALTER TABLE items
  MODIFY building VARCHAR(50) NOT NULL,
  MODIFY spot VARCHAR(30) NOT NULL,
  DROP COLUMN location;
