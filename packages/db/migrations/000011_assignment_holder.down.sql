DELETE FROM position_assignments WHERE member_id IS NULL AND deleted_at IS NOT NULL;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM position_assignments WHERE member_id IS NULL) THEN
    RAISE EXCEPTION 'masih ada pemegang jabatan tanpa data anggota; hapus dulu lewat aplikasi';
  END IF;
END $$;
DROP INDEX position_assignments_open_name_uq;
ALTER TABLE position_assignments
  DROP CONSTRAINT position_assignments_holder_ck,
  DROP COLUMN holder_name,
  DROP COLUMN note,
  DROP COLUMN sort_order,
  ALTER COLUMN member_id SET NOT NULL;
