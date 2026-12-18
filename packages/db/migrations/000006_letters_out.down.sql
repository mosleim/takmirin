DROP TABLE IF EXISTS letter_number_counters;
ALTER TABLE IF EXISTS documents DROP CONSTRAINT IF EXISTS documents_source_letter_out_fk;
DROP TABLE IF EXISTS letters_out;
DROP TABLE IF EXISTS letter_templates;
