CREATE TABLE organizations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL,
  short_name text NOT NULL DEFAULT '',
  slug       text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{3,40}$'),
  kind       text NOT NULL DEFAULT 'umum' CHECK (kind IN ('masjid','umum')),
  address    text NOT NULL DEFAULT '',
  phone      text NOT NULL DEFAULT '',
  email      text NOT NULL DEFAULT '',
  website    text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE TABLE users (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organizations(id),
  email             citext NOT NULL,
  password_hash     text NOT NULL,
  full_name         text NOT NULL,
  role              text NOT NULL CHECK (role IN ('super_admin','ketua','sekretaris','bendahara','anggota')),
  member_id         uuid,
  is_active         boolean NOT NULL DEFAULT true,
  signature_file_id uuid,
  last_login_at     timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);
CREATE UNIQUE INDEX users_org_email_uq ON users (org_id, email) WHERE deleted_at IS NULL;
CREATE INDEX users_org_idx ON users (org_id);

CREATE TABLE files (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id),
  storage_key   text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type     text NOT NULL,
  size_bytes    bigint NOT NULL CHECK (size_bytes >= 0),
  sha256        text NOT NULL,
  purpose       text NOT NULL CHECK (purpose IN ('logo','member_photo','letter_attachment','document','document_signed','letter_pdf','signature','poster','kajian_material','cash_attachment','import_csv','receipt')),
  is_public     boolean NOT NULL DEFAULT false,
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE INDEX files_org_idx ON files (org_id, purpose);
CREATE INDEX files_created_by_idx ON files (created_by);

ALTER TABLE users ADD CONSTRAINT users_signature_file_fk FOREIGN KEY (signature_file_id) REFERENCES files(id);
CREATE INDEX users_signature_file_idx ON users (signature_file_id);

CREATE TABLE organization_settings (
  org_id                uuid PRIMARY KEY REFERENCES organizations(id),
  timezone              text NOT NULL DEFAULT 'Asia/Jakarta',
  logo_file_id          uuid REFERENCES files(id),
  kop_lines             text[] NOT NULL DEFAULT '{}' CHECK (cardinality(kop_lines) <= 5),
  kop_show_logo         boolean NOT NULL DEFAULT true,
  letter_number_format  text NOT NULL DEFAULT '{NOMOR:3}/{KODE}/{ORG}/{BULAN_ROMAWI}/{TAHUN}',
  letter_number_scope   text NOT NULL DEFAULT 'global' CHECK (letter_number_scope IN ('global','per_code')),
  letter_number_reset   text NOT NULL DEFAULT 'yearly' CHECK (letter_number_reset IN ('yearly','monthly','never')),
  enabled_modules       text[] NOT NULL DEFAULT '{}',
  ramadan_ranges        jsonb NOT NULL DEFAULT '[]',
  masjid_cash_public    boolean NOT NULL DEFAULT false,
  public_site_enabled   boolean NOT NULL DEFAULT true,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organization_settings_logo_idx ON organization_settings (logo_file_id);

CREATE TABLE refresh_tokens (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id),
  user_id     uuid NOT NULL REFERENCES users(id),
  family_id   uuid NOT NULL,
  token_hash  text NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  replaced_by uuid,
  user_agent  text NOT NULL DEFAULT '',
  ip          inet,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_org_idx ON refresh_tokens (org_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['organizations','users','organization_settings'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
