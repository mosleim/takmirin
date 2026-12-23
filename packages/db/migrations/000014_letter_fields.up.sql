-- Isian khusus per templat surat; definisinya disalin ke surat agar surat tidak ikut berubah.
ALTER TABLE letter_templates ADD COLUMN fields jsonb NOT NULL DEFAULT '[]';
ALTER TABLE letters_out
  ADD COLUMN fields jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN field_values jsonb NOT NULL DEFAULT '{}';
