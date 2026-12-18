CREATE TABLE letters_in (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id),
  agenda_no     text NOT NULL,
  letter_number text NOT NULL DEFAULT '',
  sender        text NOT NULL,
  subject       text NOT NULL,
  letter_date   date NOT NULL,
  received_date date NOT NULL,
  category      text NOT NULL DEFAULT 'lainnya' CHECK (category IN ('undangan','permohonan','pemberitahuan','edaran','lainnya')),
  summary       text NOT NULL DEFAULT '',
  status        text NOT NULL DEFAULT 'baru' CHECK (status IN ('baru','diproses','didisposisi','selesai','arsip')),
  created_by    uuid REFERENCES users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX letters_in_agenda_uq ON letters_in (org_id, agenda_no);
CREATE INDEX letters_in_org_idx ON letters_in (org_id, received_date DESC);
CREATE INDEX letters_in_created_by_idx ON letters_in (created_by);
CREATE INDEX letters_in_subject_trgm ON letters_in USING gin (subject gin_trgm_ops);
CREATE INDEX letters_in_sender_trgm ON letters_in USING gin (sender gin_trgm_ops);

CREATE TABLE letter_in_attachments (
  letter_in_id uuid NOT NULL REFERENCES letters_in(id),
  file_id      uuid NOT NULL REFERENCES files(id),
  org_id       uuid NOT NULL REFERENCES organizations(id),
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (letter_in_id, file_id)
);
CREATE INDEX letter_in_attachments_file_idx ON letter_in_attachments (file_id);
CREATE INDEX letter_in_attachments_org_idx ON letter_in_attachments (org_id);

CREATE TABLE dispositions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL REFERENCES organizations(id),
  letter_in_id uuid NOT NULL REFERENCES letters_in(id),
  from_user_id uuid NOT NULL REFERENCES users(id),
  to_user_id   uuid NOT NULL REFERENCES users(id),
  instruction  text NOT NULL,
  priority     text NOT NULL DEFAULT 'biasa' CHECK (priority IN ('biasa','segera','penting')),
  due_date     date,
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','dibaca','selesai')),
  completed_at timestamptz,
  note         text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX dispositions_letter_idx ON dispositions (letter_in_id);
CREATE INDEX dispositions_to_user_idx ON dispositions (to_user_id, status);
CREATE INDEX dispositions_from_user_idx ON dispositions (from_user_id);
CREATE INDEX dispositions_org_idx ON dispositions (org_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['letters_in','dispositions'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
