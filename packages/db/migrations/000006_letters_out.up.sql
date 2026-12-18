CREATE TABLE letter_templates (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          uuid NOT NULL REFERENCES organizations(id),
  name            text NOT NULL,
  code            text NOT NULL DEFAULT '',
  subject_default text NOT NULL DEFAULT '',
  body_html       text NOT NULL DEFAULT '',
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);
CREATE INDEX letter_templates_org_idx ON letter_templates (org_id);

CREATE TABLE letters_out (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organizations(id),
  template_id       uuid REFERENCES letter_templates(id),
  code              text NOT NULL DEFAULT '',
  recipient         text NOT NULL,
  subject           text NOT NULL,
  body_html         text NOT NULL DEFAULT '',
  letter_date       date NOT NULL,
  status            text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','signing','published','void')),
  review_note       text,
  signer_ids        uuid[] NOT NULL DEFAULT '{}',
  number_seq        int,
  number_text       text,
  number_scope_key  text,
  number_period_key text,
  document_id       uuid REFERENCES documents(id),
  created_by        uuid REFERENCES users(id),
  submitted_at      timestamptz,
  approved_at       timestamptz,
  published_at      timestamptz,
  voided_at         timestamptz,
  void_reason       text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);
-- Nomor tidak pernah dipakai ulang: tidak bergantung deleted_at.
CREATE UNIQUE INDEX letters_out_number_text_uq ON letters_out (org_id, number_text) WHERE number_text IS NOT NULL;
CREATE INDEX letters_out_org_idx ON letters_out (org_id, status, letter_date DESC);
CREATE INDEX letters_out_template_idx ON letters_out (template_id);
CREATE INDEX letters_out_document_idx ON letters_out (document_id);
CREATE INDEX letters_out_created_by_idx ON letters_out (created_by);
CREATE INDEX letters_out_subject_trgm ON letters_out USING gin (subject gin_trgm_ops);
CREATE INDEX letters_out_recipient_trgm ON letters_out USING gin (recipient gin_trgm_ops);

ALTER TABLE documents ADD CONSTRAINT documents_source_letter_out_fk FOREIGN KEY (source_letter_out_id) REFERENCES letters_out(id);

CREATE TABLE letter_number_counters (
  org_id     uuid NOT NULL REFERENCES organizations(id),
  scope_key  text NOT NULL,
  period_key text NOT NULL,
  last_value int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, scope_key, period_key)
);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['letter_templates','letters_out','letter_number_counters'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
