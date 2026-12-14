-- Sample data for the dev database. Safe to run again: nothing is added twice.
-- The admin account is created by setup.js.

-- '!' is not a password hash, so nobody can log in as the demo student.
INSERT INTO users (name, email, password_hash)
SELECT 'Demo Student', 'demo@findit.local', '!' FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'demo@findit.local');

-- Added only while the demo student has no items.
INSERT INTO items
  (user_id, type, title, category, color, building, spot, room, event_date, description)
SELECT users.id, s.type, s.title, s.category, s.color, s.building, s.spot, s.room,
       CURDATE() - INTERVAL s.days_ago DAY, s.description
FROM users
JOIN (
  SELECT 'lost' AS type, 'Black backpack' AS title, 'Bags' AS category, 'Black' AS color,
         'Building H' AS building, 'Cafeteria' AS spot, NULL AS room, 2 AS days_ago,
         'Left next to a table at lunch time. It has a small keychain on the zip.' AS description
  UNION ALL SELECT 'found', 'Scientific calculator', 'Electronics', 'Gray',
         'Building C', 'Cafeteria', NULL, 1, 'Found on a chair. It has a name sticker that I have covered.'
  UNION ALL SELECT 'found', 'Set of keys', 'Keys', 'Gray',
         'Bin Alameed Café', 'Cafeteria', NULL, 3, 'A few keys on one ring, left on an outside table.'
  UNION ALL SELECT 'lost', 'Blue water bottle', 'Other', 'Blue',
         'Building H', 'Classroom', 'H204', 4, 'Metal bottle, forgotten after the morning lecture.'
  UNION ALL SELECT 'found', 'USB flash drive', 'Electronics', 'Red',
         'Building C', 'Lab', 'C301', 5, 'Was still plugged into one of the computers.'
  UNION ALL SELECT 'lost', 'Student ID card', 'ID & Cards', 'White',
         'Building L', 'Library hall', NULL, 6, 'Probably dropped near the study desks.'
  UNION ALL SELECT 'found', 'Gray hoodie', 'Clothing', 'Gray',
         'Sports Hall', 'Other', NULL, 7, 'Left on a bench by the gym.'
  UNION ALL SELECT 'lost', 'Reading glasses', 'Accessories', 'Brown',
         'Bus Station', 'Bus', NULL, 8, 'In a brown case. I may have left them on the bus.'
) AS s
WHERE users.email = 'demo@findit.local'
  AND NOT EXISTS (SELECT 1 FROM items WHERE items.user_id = users.id);
