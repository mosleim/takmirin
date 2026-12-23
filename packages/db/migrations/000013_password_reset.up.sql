-- Token lupa sandi (hanya hash-nya). Terpakai atau digantikan = deleted_at terisi.
CREATE TABLE password_reset_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organizations(id),
  user_id    uuid NOT NULL REFERENCES users(id),
  -- Alamat yang dikirimi: batas jumlah email dihitung per alamat, lintas akun dan organisasi.
  email      citext NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
-- Hanya tautan terakhir yang berlaku.
CREATE UNIQUE INDEX password_reset_tokens_active_uq ON password_reset_tokens (user_id) WHERE deleted_at IS NULL;
CREATE INDEX password_reset_tokens_user_idx ON password_reset_tokens (org_id, user_id, created_at);
CREATE INDEX password_reset_tokens_email_idx ON password_reset_tokens (email, created_at);
CREATE TRIGGER password_reset_tokens_set_updated_at BEFORE UPDATE ON password_reset_tokens FOR EACH ROW EXECUTE FUNCTION set_updated_at();
