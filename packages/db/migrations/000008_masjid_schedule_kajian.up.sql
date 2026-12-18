CREATE TABLE masjid_schedules (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organizations(id),
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  kind           text NOT NULL CHECK (kind IN ('imam','khatib')),
  prayer         text NOT NULL CHECK (prayer IN ('subuh','dzuhur','ashar','maghrib','isya','jumat','tarawih','idul_fitri','idul_adha','lainnya')),
  member_id      uuid REFERENCES members(id),
  assignee_name  text,
  topic          text,
  notes          text NOT NULL DEFAULT '',
  status         text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
  h1_notified_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  deleted_at     timestamptz,
  CHECK (ends_at >= starts_at),
  CHECK (member_id IS NOT NULL OR assignee_name IS NOT NULL)
);
CREATE UNIQUE INDEX masjid_schedules_slot_uq ON masjid_schedules (org_id, starts_at, kind, prayer) WHERE deleted_at IS NULL AND status <> 'cancelled';
CREATE INDEX masjid_schedules_org_idx ON masjid_schedules (org_id, starts_at);
CREATE INDEX masjid_schedules_member_idx ON masjid_schedules (member_id, starts_at);

CREATE TABLE masjid_schedule_changes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organizations(id),
  schedule_id    uuid NOT NULL REFERENCES masjid_schedules(id),
  from_member_id uuid REFERENCES members(id),
  from_name      text,
  to_member_id   uuid REFERENCES members(id),
  to_name        text,
  reason         text NOT NULL DEFAULT '',
  changed_by     uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX masjid_schedule_changes_schedule_idx ON masjid_schedule_changes (schedule_id);
CREATE INDEX masjid_schedule_changes_org_idx ON masjid_schedule_changes (org_id);
CREATE INDEX masjid_schedule_changes_from_idx ON masjid_schedule_changes (from_member_id);
CREATE INDEX masjid_schedule_changes_to_idx ON masjid_schedule_changes (to_member_id);
CREATE INDEX masjid_schedule_changes_by_idx ON masjid_schedule_changes (changed_by);

CREATE TABLE masjid_kajian (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organizations(id),
  title             text NOT NULL,
  speaker_name      text NOT NULL DEFAULT '',
  speaker_member_id uuid REFERENCES members(id),
  category          text NOT NULL DEFAULT '',
  starts_at         timestamptz NOT NULL,
  ends_at           timestamptz,
  location          text NOT NULL DEFAULT '',
  description       text NOT NULL DEFAULT '',
  poster_file_id    uuid REFERENCES files(id),
  status            text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','cancelled')),
  attendance_count  int CHECK (attendance_count IS NULL OR attendance_count >= 0),
  attendance_notes  text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);
CREATE INDEX masjid_kajian_org_idx ON masjid_kajian (org_id, starts_at);
CREATE INDEX masjid_kajian_speaker_idx ON masjid_kajian (speaker_member_id);
CREATE INDEX masjid_kajian_poster_idx ON masjid_kajian (poster_file_id);
CREATE INDEX masjid_kajian_title_trgm ON masjid_kajian USING gin (title gin_trgm_ops);

CREATE TABLE masjid_kajian_materials (
  kajian_id  uuid NOT NULL REFERENCES masjid_kajian(id),
  file_id    uuid NOT NULL REFERENCES files(id),
  title      text NOT NULL DEFAULT '',
  org_id     uuid NOT NULL REFERENCES organizations(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kajian_id, file_id)
);
CREATE INDEX masjid_kajian_materials_file_idx ON masjid_kajian_materials (file_id);
CREATE INDEX masjid_kajian_materials_org_idx ON masjid_kajian_materials (org_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['masjid_schedules','masjid_kajian'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
