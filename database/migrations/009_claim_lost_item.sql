-- SET NULL, so deleting a lost report never takes the claim with it.
ALTER TABLE claims
  ADD COLUMN lost_item_id INT UNSIGNED NULL AFTER proof_photo_path,
  ADD CONSTRAINT fk_claims_lost_item FOREIGN KEY (lost_item_id) REFERENCES items (id) ON DELETE SET NULL;
