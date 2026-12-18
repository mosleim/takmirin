DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS organization_settings;
ALTER TABLE IF EXISTS users DROP CONSTRAINT IF EXISTS users_signature_file_fk;
DROP TABLE IF EXISTS files;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS organizations;
