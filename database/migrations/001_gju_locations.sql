-- Splits items.location into building, spot and room. Standard SQL (MySQL and MariaDB). migrate.js runs it only while
-- "location" exists, after adding the missing new columns itself (ADD COLUMN IF NOT EXISTS is MariaDB-only).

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
