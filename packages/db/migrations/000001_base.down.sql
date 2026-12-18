DROP FUNCTION IF EXISTS gen_verify_code();
DROP FUNCTION IF EXISTS prevent_modification();
DROP FUNCTION IF EXISTS set_updated_at();
-- Ekstensi sengaja tidak di-drop: dipakai bersama DB dan dibuat juga oleh docker/db-init.
