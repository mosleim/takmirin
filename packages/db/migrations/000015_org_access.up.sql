-- Status akses yang diatur pengelola layanan lewat API platform; aplikasi tidak menghitung tanggalnya.
ALTER TABLE organizations
  ADD COLUMN access text NOT NULL DEFAULT 'full' CHECK (access IN ('full', 'warning', 'readonly', 'blocked')),
  ADD COLUMN access_until timestamptz,
  ADD COLUMN access_pay_url text NOT NULL DEFAULT '';
