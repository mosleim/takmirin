-- Fixture C.10: organisasi kedua dengan satu anggota & satu surat masuk (UUID tetap) untuk uji isolasi lintas-org.
-- Idempoten. Dimuat `make e2e` lewat psql sebelum suite.
INSERT INTO organizations (id, name, slug) VALUES ('b0b0b0b0-0000-4000-8000-00000000000b', 'Organisasi B (fixture)', 'org-b')
ON CONFLICT DO NOTHING;
INSERT INTO members (id, org_id, full_name) VALUES ('b0b0b0b0-0000-4000-8000-0000000000b1', 'b0b0b0b0-0000-4000-8000-00000000000b', 'Anggota Org B')
ON CONFLICT DO NOTHING;
INSERT INTO letters_in (id, org_id, agenda_no, sender, subject, letter_date, received_date)
VALUES ('b0b0b0b0-0000-4000-8000-0000000000c1', 'b0b0b0b0-0000-4000-8000-00000000000b', 'B-001', 'Pengirim B', 'Surat rahasia org B', current_date, current_date)
ON CONFLICT DO NOTHING;
