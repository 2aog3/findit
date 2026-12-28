-- First word becomes the first name, the rest the last name. A one-word name (the admin) has no last name.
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
