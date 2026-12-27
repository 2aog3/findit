-- One name column becomes first_name and last_name. The first word is the first name and
-- the rest is the last name, so "Demo Student 1" becomes "Demo" and "Student 1". A name of
-- one word (the admin's "Admin") leaves the last name empty. Both are cut to 50 characters.
ALTER TABLE users
  ADD COLUMN first_name VARCHAR(50) NOT NULL DEFAULT '' AFTER id,
  ADD COLUMN last_name VARCHAR(50) NOT NULL DEFAULT '' AFTER first_name;
UPDATE users SET
  first_name = LEFT(SUBSTRING_INDEX(TRIM(name), ' ', 1), 50),
  last_name = LEFT(TRIM(SUBSTRING(TRIM(name), CHAR_LENGTH(SUBSTRING_INDEX(TRIM(name), ' ', 1)) + 1)), 50);
ALTER TABLE users
  DROP COLUMN name,
  MODIFY first_name VARCHAR(50) NOT NULL,
  MODIFY last_name VARCHAR(50) NOT NULL;
