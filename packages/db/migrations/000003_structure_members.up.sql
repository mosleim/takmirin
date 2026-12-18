CREATE TABLE periods (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id     uuid NOT NULL REFERENCES organizations(id),
  name       text NOT NULL,
  start_date date NOT NULL,
  end_date   date NOT NULL,
  is_active  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CHECK (end_date >= start_date)
);
CREATE UNIQUE INDEX periods_one_active_uq ON periods (org_id) WHERE is_active AND deleted_at IS NULL;
CREATE INDEX periods_org_idx ON periods (org_id, start_date);

CREATE TABLE positions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id),
  period_id   uuid NOT NULL REFERENCES periods(id),
  parent_id   uuid REFERENCES positions(id),
  title       text NOT NULL,
  description text NOT NULL DEFAULT '',
  sort_order  int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz,
  CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX positions_period_parent_idx ON positions (period_id, parent_id);
CREATE INDEX positions_org_idx ON positions (org_id);
CREATE INDEX positions_parent_idx ON positions (parent_id);

CREATE TABLE members (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id        uuid NOT NULL REFERENCES organizations(id),
  member_no     text,
  full_name     text NOT NULL,
  gender        text CHECK (gender IN ('L','P')),
  birth_date    date,
  phone         text NOT NULL DEFAULT '',
  email         text NOT NULL DEFAULT '',
  address       text NOT NULL DEFAULT '',
  join_date     date,
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  photo_file_id uuid REFERENCES files(id),
  notes         text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE UNIQUE INDEX members_org_member_no_uq ON members (org_id, member_no) WHERE member_no IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX members_org_status_idx ON members (org_id, status);
CREATE INDEX members_photo_idx ON members (photo_file_id);
CREATE INDEX members_full_name_trgm ON members USING gin (full_name gin_trgm_ops);

ALTER TABLE users ADD CONSTRAINT users_member_fk FOREIGN KEY (member_id) REFERENCES members(id);
CREATE INDEX users_member_idx ON users (member_id);

CREATE TABLE position_assignments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id),
  position_id uuid NOT NULL REFERENCES positions(id),
  member_id   uuid NOT NULL REFERENCES members(id),
  start_date  date NOT NULL,
  end_date    date,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);
CREATE UNIQUE INDEX position_assignments_open_uq ON position_assignments (position_id, member_id) WHERE deleted_at IS NULL AND end_date IS NULL;
CREATE INDEX position_assignments_member_idx ON position_assignments (member_id);
CREATE INDEX position_assignments_org_idx ON position_assignments (org_id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['periods','positions','members','position_assignments'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
