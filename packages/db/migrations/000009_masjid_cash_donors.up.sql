CREATE TABLE masjid_donors (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id       uuid NOT NULL REFERENCES organizations(id),
  name         text NOT NULL,
  phone        text NOT NULL DEFAULT '',
  email        text NOT NULL DEFAULT '',
  address      text NOT NULL DEFAULT '',
  is_anonymous boolean NOT NULL DEFAULT false,
  notes        text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
CREATE INDEX masjid_donors_org_idx ON masjid_donors (org_id);
CREATE INDEX masjid_donors_name_trgm ON masjid_donors USING gin (name gin_trgm_ops);

CREATE TABLE masjid_donation_plans (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id            uuid NOT NULL REFERENCES organizations(id),
  donor_id          uuid NOT NULL REFERENCES masjid_donors(id),
  amount            bigint NOT NULL CHECK (amount > 0),
  frequency         text NOT NULL CHECK (frequency IN ('weekly','monthly')),
  day_of_week       int CHECK (day_of_week BETWEEN 0 AND 6),
  day_of_month      int CHECK (day_of_month BETWEEN 1 AND 28),
  start_on          date NOT NULL,
  end_on            date,
  purpose           text NOT NULL DEFAULT 'infaq',
  is_active         boolean NOT NULL DEFAULT true,
  last_generated_on date,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  deleted_at        timestamptz
);
CREATE INDEX masjid_donation_plans_org_idx ON masjid_donation_plans (org_id, is_active);
CREATE INDEX masjid_donation_plans_donor_idx ON masjid_donation_plans (donor_id);

CREATE TABLE masjid_donations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id              uuid NOT NULL REFERENCES organizations(id),
  donor_id            uuid REFERENCES masjid_donors(id),
  donor_name          text NOT NULL DEFAULT '',
  amount              bigint NOT NULL CHECK (amount > 0),
  status              text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','received','cancelled')),
  received_on         date,
  due_on              date,
  method              text NOT NULL DEFAULT 'tunai' CHECK (method IN ('tunai','transfer','qris')),
  purpose             text NOT NULL DEFAULT 'infaq' CHECK (purpose IN ('infaq','sedekah','zakat','wakaf','pembangunan','lainnya')),
  is_anonymous        boolean NOT NULL DEFAULT false,
  receipt_no          text,
  plan_id             uuid REFERENCES masjid_donation_plans(id),
  cash_transaction_id uuid,
  note                text NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz
);
CREATE UNIQUE INDEX masjid_donations_receipt_uq ON masjid_donations (org_id, receipt_no) WHERE receipt_no IS NOT NULL;
CREATE UNIQUE INDEX masjid_donations_plan_due_uq ON masjid_donations (plan_id, due_on) WHERE plan_id IS NOT NULL;
CREATE INDEX masjid_donations_org_idx ON masjid_donations (org_id, status, received_on);
CREATE INDEX masjid_donations_donor_idx ON masjid_donations (donor_id);
CREATE INDEX masjid_donations_cash_idx ON masjid_donations (cash_transaction_id);

CREATE TABLE masjid_cash_transactions (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id             uuid NOT NULL REFERENCES organizations(id),
  occurred_on        date NOT NULL,
  type               text NOT NULL CHECK (type IN ('in','out')),
  category           text NOT NULL,
  amount             bigint NOT NULL CHECK (amount > 0),
  description        text NOT NULL DEFAULT '',
  source             text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','donation')),
  donation_id        uuid REFERENCES masjid_donations(id),
  attachment_file_id uuid REFERENCES files(id),
  created_by         uuid REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz
);
CREATE INDEX masjid_cash_transactions_running_idx ON masjid_cash_transactions (org_id, occurred_on, created_at, id);
CREATE INDEX masjid_cash_transactions_donation_idx ON masjid_cash_transactions (donation_id);
CREATE INDEX masjid_cash_transactions_file_idx ON masjid_cash_transactions (attachment_file_id);
CREATE INDEX masjid_cash_transactions_by_idx ON masjid_cash_transactions (created_by);

ALTER TABLE masjid_donations ADD CONSTRAINT masjid_donations_cash_fk FOREIGN KEY (cash_transaction_id) REFERENCES masjid_cash_transactions(id);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['masjid_donors','masjid_donation_plans','masjid_donations','masjid_cash_transactions'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t || '_set_updated_at', t);
  END LOOP;
END $$;
