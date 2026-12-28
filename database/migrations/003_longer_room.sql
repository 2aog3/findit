-- longer, because rooms can now start with "SI"
ALTER TABLE items MODIFY COLUMN room VARCHAR(5) NULL;
