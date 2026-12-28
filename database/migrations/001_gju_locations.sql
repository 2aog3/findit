-- Standard SQL, for MySQL and MariaDB. migrate.js adds the new columns first and runs this only while
-- "location" exists.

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
