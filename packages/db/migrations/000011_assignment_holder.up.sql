-- Pemegang jabatan boleh anggota atau nama saja, berketerangan dan berurutan.
ALTER TABLE position_assignments
  ALTER COLUMN member_id DROP NOT NULL,
  ADD COLUMN holder_name text,
  ADD COLUMN note text NOT NULL DEFAULT '',
  ADD COLUMN sort_order int NOT NULL DEFAULT 0,
  ADD CONSTRAINT position_assignments_holder_ck CHECK (num_nonnulls(member_id, holder_name) = 1);
CREATE UNIQUE INDEX position_assignments_open_name_uq ON position_assignments (position_id, lower(holder_name))
  WHERE deleted_at IS NULL AND end_date IS NULL AND holder_name IS NOT NULL;
-- data lama mengikuti urutan tampil sebelumnya (tanggal mulai, nama)
UPDATE position_assignments pa SET sort_order = r.n FROM (
  SELECT a.id, row_number() OVER (PARTITION BY a.position_id ORDER BY a.start_date, m.full_name, a.id) AS n
  FROM position_assignments a JOIN members m ON m.id = a.member_id) r
WHERE pa.id = r.id;
