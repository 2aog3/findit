-- Splits items.location into building, spot and room (GJU campus locations).
-- MariaDB syntax. database/migrate.js runs this only while "location" exists.
-- ALTER TABLE cannot be rolled back, so IF NOT EXISTS lets a half-done run finish.

ALTER TABLE items
  ADD COLUMN IF NOT EXISTS building VARCHAR(50) NULL AFTER color,
  ADD COLUMN IF NOT EXISTS spot VARCHAR(30) NULL AFTER building,
  ADD COLUMN IF NOT EXISTS room CHAR(4) NULL AFTER spot;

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
