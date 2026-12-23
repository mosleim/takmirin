-- Permintaan pendaftaran mandiri. org_id NULL sampai diverifikasi: organisasinya belum ada.
CREATE TABLE signup_requests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid REFERENCES organizations(id),
  org_name      text NOT NULL,
  org_kind      text NOT NULL CHECK (org_kind IN ('masjid','umum')),
  slug          text NOT NULL CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  full_name     text NOT NULL,
  email         citext NOT NULL,
  password_hash text NOT NULL,
  token_hash    text NOT NULL UNIQUE,
  expires_at    timestamptz NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
-- Satu permintaan aktif menahan satu alamat (yang kedaluwarsa dilepas saat alamatnya diminta lagi).
CREATE UNIQUE INDEX signup_requests_slug_uq ON signup_requests (slug) WHERE deleted_at IS NULL AND org_id IS NULL;
CREATE INDEX signup_requests_created_idx ON signup_requests (created_at);
CREATE INDEX signup_requests_org_idx ON signup_requests (org_id);
CREATE TRIGGER signup_requests_set_updated_at BEFORE UPDATE ON signup_requests FOR EACH ROW EXECUTE FUNCTION set_updated_at();
