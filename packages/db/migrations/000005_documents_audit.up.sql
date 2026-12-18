CREATE TABLE documents (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id              uuid NOT NULL REFERENCES organizations(id),
  title               text NOT NULL,
  category            text NOT NULL DEFAULT 'umum' CHECK (category IN ('umum','keputusan','laporan','kontrak','lainnya')),
  kind                text NOT NULL DEFAULT 'upload' CHECK (kind IN ('upload','letter_out')),
  source_letter_out_id uuid,
  file_id             uuid NOT NULL REFERENCES files(id),
  file_sha256         text NOT NULL,
  status              text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','signing','signed','declined')),
  locked_at           timestamptz,
  signed_file_id      uuid REFERENCES files(id),
  signed_sha256       text,
  verify_code         text NOT NULL UNIQUE DEFAULT gen_verify_code(),
  completed_at        timestamptz,
  declined_reason     text,
  created_by          uuid REFERENCES users(id),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz
);
CREATE INDEX documents_org_idx ON documents (org_id, status, created_at DESC);
CREATE INDEX documents_file_idx ON documents (file_id);
CREATE INDEX documents_signed_file_idx ON documents (signed_file_id);
CREATE INDEX documents_created_by_idx ON documents (created_by);
CREATE INDEX documents_source_letter_idx ON documents (source_letter_out_id);
CREATE INDEX documents_title_trgm ON documents USING gin (title gin_trgm_ops);

CREATE FUNCTION documents_lock_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'document % is locked: delete is not allowed', OLD.id USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.file_id IS DISTINCT FROM OLD.file_id
       OR NEW.file_sha256 IS DISTINCT FROM OLD.file_sha256
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.verify_code IS DISTINCT FROM OLD.verify_code
       OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'document % is locked: file, title, verify_code and deletion are immutable', OLD.id USING ERRCODE = 'integrity_constraint_violation';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER documents_lock_guard BEFORE UPDATE OR DELETE ON documents FOR EACH ROW EXECUTE FUNCTION documents_lock_guard();
CREATE TRIGGER documents_set_updated_at BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE document_signatures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organizations(id),
  document_id       uuid NOT NULL REFERENCES documents(id),
  signer_user_id    uuid NOT NULL REFERENCES users(id),
  step_order        int NOT NULL,
  status            text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','signed','declined')),
  signed_at         timestamptz,
  decline_reason    text,
  doc_sha256        text,
  signature_file_id uuid REFERENCES files(id),
  ip                inet,
  user_agent        text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, step_order),
  UNIQUE (document_id, signer_user_id)
);
CREATE INDEX document_signatures_signer_idx ON document_signatures (signer_user_id, status);
CREATE INDEX document_signatures_org_idx ON document_signatures (org_id);
CREATE INDEX document_signatures_file_idx ON document_signatures (signature_file_id);
CREATE TRIGGER document_signatures_set_updated_at BEFORE UPDATE ON document_signatures FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE audit_logs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id),
  actor_user_id uuid REFERENCES users(id),
  actor_name    text NOT NULL DEFAULT '',
  action        text NOT NULL CHECK (action IN ('create','update','delete','login','logout','sign','decline','approve','reject','void','publish','activate','import','export','swap','confirm','cancel','other')),
  entity_type   text NOT NULL,
  entity_id     uuid,
  summary       text NOT NULL DEFAULT '',
  changes       jsonb,
  ip            inet,
  user_agent    text,
  request_id    text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_org_created_idx ON audit_logs (org_id, created_at DESC);
CREATE INDEX audit_logs_entity_idx ON audit_logs (org_id, entity_type, entity_id);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_user_id);
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION prevent_modification();
