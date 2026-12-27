-- A WhatsApp number on the user, and an optional photo on a claim.
ALTER TABLE users ADD COLUMN phone VARCHAR(16) NULL AFTER is_active;
ALTER TABLE claims ADD COLUMN proof_photo_path VARCHAR(255) NULL AFTER proof;
