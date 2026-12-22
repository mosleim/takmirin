package main

import (
	"fmt"
	"image/color"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/notify"
	"github.com/takmirin/api/internal/platform/pdf"
)

type m = map[string]any

func (s *seeder) profile() error {
	// perlu diterapkan bila profil atau pengaturan belum sesuai seed (jumlah pelanggar > 0).
	pending, err := s.empty(`SELECT (SELECT count(*) FROM organizations WHERE id = $1 AND (short_name <> 'AHK' OR phone = ''))
		+ (SELECT count(*) FROM organization_settings WHERE org_id = $1 AND NOT (masjid_cash_public AND cardinality(kop_lines) > 0
			AND logo_file_id IS NOT NULL AND jsonb_array_length(ramadan_ranges) >= 2))`)
	if err != nil || pending {
		return err
	}
	admin, err := s.as("super_admin")
	if err != nil {
		return err
	}
	if _, err := admin.call("PATCH", "/organization", m{"name": "Masjid Al-Hikmah", "short_name": "AHK",
		"address": "Jl. Merdeka No. 1, Kel. Sukamaju, Kec. Cibeunying, Kota Bandung", "phone": "022-7301234",
		"email": "info@alhikmah.test", "website": "https://alhikmah.test"}); err != nil {
		return err
	}
	if _, err := admin.upload("PUT", "/organization/logo", nil, "logo.png", "image/png", logoPNG()); err != nil {
		return err
	}
	_, err = admin.call("PATCH", "/organization/settings", m{
		"timezone":      "Asia/Jakarta",
		"kop_lines":     []string{"TAKMIR MASJID AL-HIKMAH", "Jl. Merdeka No. 1, Kec. Cibeunying, Kota Bandung", "Telp. 022-7301234 | info@alhikmah.test"},
		"kop_show_logo": true,
		"ramadan_ranges": []m{
			{"year": 2026, "start": "2026-02-18", "end": "2026-03-19"},
			{"year": 2027, "start": "2027-02-08", "end": "2027-03-09"},
		},
		"masjid_cash_public": true, "public_site_enabled": true,
	})
	return err
}

// signatures: gambar TTD (PNG buatan program) untuk ketua, sekretaris, bendahara.
func (s *seeder) signatures() error {
	for i, role := range []string{"ketua", "sekretaris", "bendahara"} {
		var n int
		if err := s.d.Pool.QueryRow(s.ctx, `SELECT count(*) FROM files WHERE org_id=$1 AND purpose='signature' AND created_by=$2::uuid`, s.org.ID, s.uid[role]).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			continue
		}
		c, err := s.as(role)
		if err != nil {
			return err
		}
		if _, err := c.upload("PUT", "/users/me/signature", nil, "ttd.png", "image/png", signaturePNG(i+1)); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) periods() error {
	todo, err := s.empty(`SELECT count(*) FROM periods WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	c, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	if _, err := c.call("POST", "/periods", m{"name": "Periode 2023-2025", "start_date": "2023-01-01", "end_date": "2025-12-31"}); err != nil {
		return err
	}
	id, err := c.id("POST", "/periods", m{"name": "Periode 2026-2028", "start_date": "2026-01-01", "end_date": "2028-12-31"})
	if err != nil {
		return err
	}
	_, err = c.call("POST", "/periods/"+id+"/activate", nil)
	return err
}

func (s *seeder) membersAndPositions() error {
	var c *client
	todo, err := s.empty(`SELECT count(*) FROM members WHERE org_id=$1`)
	if err != nil {
		return err
	}
	if todo {
		if c, err = s.as("sekretaris"); err != nil {
			return err
		}
		streets := []string{"Jl. Merdeka", "Jl. Melati", "Jl. Kenanga", "Jl. Cempaka", "Jl. Anggrek"}
		for i, p := range memberData {
			body := m{"full_name": p.name, "member_no": fmt.Sprintf("AHK-%04d", i+1), "gender": p.gender,
				"birth_date": fmt.Sprintf("%d-%02d-%02d", 1960+(i*7)%40, 1+(i*5)%12, 1+(i*11)%28),
				"phone":      fmt.Sprintf("0812%08d", 31450000+i*1379), "address": fmt.Sprintf("%s No. %d, RT 0%d/RW 0%d", streets[i%5], 3+i*2, 1+i%4, 1+i%3),
				"join_date": fmt.Sprintf("%d-%02d-15", 2018+i%8, 1+i%12), "status": "active"}
			if i%3 != 2 {
				body["email"] = fmt.Sprintf("anggota%02d@alhikmah.test", i+1)
			}
			if i == 35 {
				body["status"] = "inactive"
			}
			id, err := c.id("POST", "/members", body)
			if err != nil {
				return err
			}
			s.members = append(s.members, id)
		}
		// tautkan akun ke anggota (ketua, sekretaris, bendahara, anggota = indeks 0..3)
		admin, err := s.as("super_admin")
		if err != nil {
			return err
		}
		for i, role := range []string{"ketua", "sekretaris", "bendahara", "anggota"} {
			if _, err := admin.call("PATCH", "/users/"+s.uid[role], m{"member_id": s.members[i]}); err != nil {
				return err
			}
		}
	}
	if err := s.loadMembers(); err != nil {
		return err
	}
	todo, err = s.empty(`SELECT count(*) FROM positions WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	if c, err = s.as("sekretaris"); err != nil {
		return err
	}
	var period string
	if err := s.d.Pool.QueryRow(s.ctx, `SELECT id::text FROM periods WHERE org_id=$1 AND is_active AND deleted_at IS NULL`, s.org.ID).Scan(&period); err != nil {
		return err
	}
	posIDs := make([]string, len(positionData))
	for i, p := range positionData {
		body := m{"period_id": period, "title": p.title, "sort_order": i}
		if strings.HasPrefix(p.title, "Seksi ") {
			body["category"] = "seksi"
		}
		if p.parent >= 0 {
			body["parent_id"] = posIDs[p.parent]
		}
		if posIDs[i], err = c.id("POST", "/positions", body); err != nil {
			return err
		}
		if _, err := c.call("POST", "/positions/"+posIDs[i]+"/assignments", m{"member_id": s.members[p.member], "start_date": "2026-01-01"}); err != nil {
			return err
		}
	}
	// dewan dengan pemegang dari luar: nama saja, tanpa data anggota
	penasehat, err := c.id("POST", "/positions", m{"period_id": period, "title": "Penasehat", "category": "dewan", "sort_order": len(positionData)})
	if err != nil {
		return err
	}
	_, err = c.call("POST", "/positions/"+penasehat+"/assignments", m{"holder_name": "Bapak Lurah Contoh", "note": "Lurah setempat", "start_date": "2026-01-01"})
	return err
}

// loadMembers mengisi s.members (urut nomor anggota) bila blok anggota dilewati.
func (s *seeder) loadMembers() error {
	if len(s.members) > 0 {
		return nil
	}
	rows, err := s.d.Pool.Query(s.ctx, `SELECT id::text FROM members WHERE org_id=$1 AND deleted_at IS NULL ORDER BY member_no`, s.org.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		s.members = append(s.members, id)
	}
	return rows.Err()
}

func (s *seeder) lettersIn() error {
	todo, err := s.empty(`SELECT count(*) FROM letters_in WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	sec, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	type li struct{ cat, sender, subject, summary string }
	data := []li{
		{"undangan", "Kementerian Agama Kota Bandung", "Undangan Rapat Koordinasi Pengurus Masjid", "Rapat koordinasi tahunan pengurus masjid se-kecamatan."},
		{"permohonan", "SD Islam Terpadu Nurul Ilmi", "Permohonan Penggunaan Aula untuk Wisuda Tahfidz", "Permohonan pemakaian aula masjid untuk kegiatan wisuda tahfidz."},
		{"pemberitahuan", "PLN UP3 Bandung", "Pemberitahuan Pemadaman Listrik Terjadwal", "Pemadaman listrik untuk pemeliharaan jaringan pada hari Minggu pagi."},
		{"edaran", "Dewan Masjid Indonesia Kota Bandung", "Edaran Persiapan Ramadan 1448 H", "Pedoman persiapan ibadah dan kegiatan Ramadan."},
		{"permohonan", "Karang Taruna RW 05", "Permohonan Bantuan Kegiatan Bakti Sosial", "Permohonan dukungan dana dan tempat untuk bakti sosial."},
		{"undangan", "Panitia Qurban Kelurahan Sukamaju", "Undangan Koordinasi Penyembelihan Hewan Qurban", "Koordinasi teknis penyembelihan dan distribusi daging qurban."},
		{"lainnya", "Bank Syariah Mitra", "Penawaran Kerja Sama Layanan Infaq Digital", "Penawaran layanan QRIS untuk penerimaan infaq."},
		{"pemberitahuan", "Kelurahan Sukamaju", "Pemberitahuan Kerja Bakti Lingkungan", "Kerja bakti lingkungan bersama warga setiap awal bulan."},
	}
	ids := make([]string, len(data))
	for i, l := range data {
		body := m{"category": l.cat, "letter_date": ymd(s.day(-30 + i*3)), "received_date": ymd(s.day(-28 + i*3)), "sender": l.sender,
			"subject": l.subject, "summary": l.summary, "letter_number": fmt.Sprintf("%03d/EXT/%d", 120+i*7, s.now.Year())}
		if ids[i], err = sec.id("POST", "/letters-in", body); err != nil {
			return err
		}
	}
	status := func(i int, to ...string) error {
		for _, t := range to {
			if _, err := sec.call("PATCH", "/letters-in/"+ids[i]+"/status", m{"status": t}); err != nil {
				return err
			}
		}
		return nil
	}
	// 0,1,2 tetap baru; 3 diproses; 4,5 didisposisi (otomatis lewat disposisi); 6 selesai; 7 arsip
	if err := status(3, "diproses"); err != nil {
		return err
	}
	if err := status(6, "diproses", "didisposisi", "selesai"); err != nil {
		return err
	}
	if err := status(7, "diproses", "didisposisi", "selesai", "arsip"); err != nil {
		return err
	}
	disp := func(letter int, role, instr, prio string, due int) (string, error) {
		return sec.id("POST", "/letters-in/"+ids[letter]+"/dispositions", m{"to_user_id": s.uid[role], "instruction": instr, "priority": prio, "due_date": ymd(s.day(due))})
	}
	if _, err := disp(4, "ketua", "Mohon hadir mewakili pengurus dan laporkan hasilnya pada rapat berikutnya.", "segera", 5); err != nil {
		return err
	}
	d2, err := disp(4, "bendahara", "Siapkan anggaran konsumsi dan transportasi untuk kegiatan ini.", "biasa", 7)
	if err != nil {
		return err
	}
	d3, err := disp(5, "ketua", "Koordinasikan dengan panitia qurban dan seksi sosial.", "penting", 10)
	if err != nil {
		return err
	}
	d4, err := disp(6, "sekretaris", "Balas surat dan arsipkan setelah selesai.", "biasa", -2)
	if err != nil {
		return err
	}
	step := func(role, id string, to ...string) error {
		c, err := s.as(role)
		if err != nil {
			return err
		}
		for _, t := range to {
			if _, err := c.call("PATCH", "/dispositions/"+id, m{"status": t}); err != nil {
				return err
			}
		}
		return nil
	}
	if err := step("bendahara", d2, "dibaca"); err != nil {
		return err
	}
	if err := step("ketua", d3, "dibaca"); err != nil {
		return err
	}
	return step("sekretaris", d4, "dibaca", "selesai")
}

func (s *seeder) lettersOut() error {
	var sec *client
	todo, err := s.empty(`SELECT count(*) FROM letter_templates WHERE org_id=$1`)
	if err != nil {
		return err
	}
	letters, err := s.empty(`SELECT count(*) FROM letters_out WHERE org_id=$1`)
	if err != nil {
		return err
	}
	if todo || letters {
		if sec, err = s.as("sekretaris"); err != nil {
			return err
		}
	}
	tpl := map[string]string{}
	if todo {
		defs := []struct{ code, name, subject, body string }{
			{"UND", "Undangan", "Undangan Kegiatan",
				"<p>Kepada Yth. {{penerima}}</p><p>Assalamu'alaikum warahmatullahi wabarakatuh.</p><p>Dengan hormat, kami mengundang Bapak/Ibu pada kegiatan sebagaimana perihal {{perihal}}. Surat ini bernomor {{nomor}} tertanggal {{tanggal}}.</p><p>Atas perhatian dan kehadirannya kami ucapkan terima kasih. Wassalamu'alaikum warahmatullahi wabarakatuh.</p>"},
			{"PBR", "Pemberitahuan", "Pemberitahuan",
				"<p>Kepada Yth. {{penerima}}</p><p>Assalamu'alaikum warahmatullahi wabarakatuh.</p><p>Dengan ini kami sampaikan pemberitahuan terkait {{perihal}} (nomor {{nomor}}, tanggal {{tanggal}}) dari {{org}}, {{alamat_org}}.</p><p>Demikian pemberitahuan ini, atas perhatiannya kami ucapkan terima kasih.</p>"},
			{"PMH", "Permohonan", "Permohonan",
				"<p>Kepada Yth. {{penerima}}</p><p>Assalamu'alaikum warahmatullahi wabarakatuh.</p><p>Bersama surat ini kami mengajukan permohonan terkait {{perihal}}. Nomor surat {{nomor}}, tanggal {{tanggal}}.</p><p>Besar harapan kami permohonan ini dapat dikabulkan. Jazakumullahu khairan.</p>"},
		}
		for _, t := range defs {
			if tpl[t.code], err = sec.id("POST", "/letter-templates", m{"code": t.code, "name": t.name, "subject_default": t.subject, "body_html": t.body}); err != nil {
				return err
			}
		}
	} else {
		rows, err := s.d.Pool.Query(s.ctx, `SELECT code, id::text FROM letter_templates WHERE org_id=$1 AND deleted_at IS NULL`, s.org.ID)
		if err != nil {
			return err
		}
		for rows.Next() {
			var c, id string
			if err := rows.Scan(&c, &id); err != nil {
				return err
			}
			tpl[c] = id
		}
		rows.Close()
	}
	todo, err = s.empty(`SELECT count(*) FROM letters_out WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	letter := func(code, recipient, subject, body string, dayOffset int, signers ...string) (string, error) {
		ids := make([]string, len(signers))
		for i, r := range signers {
			ids[i] = s.uid[r]
		}
		return sec.id("POST", "/letters-out", m{"code": code, "template_id": tpl[code], "recipient": recipient, "subject": subject, "body_html": body,
			"letter_date": ymd(s.day(dayOffset)), "signer_ids": ids})
	}
	body := func(p string) string {
		return "<p>Kepada Yth. {{penerima}}</p><p>Assalamu'alaikum warahmatullahi wabarakatuh.</p><p>" + p + "</p><p>Nomor surat: {{nomor}}.</p><p>Wassalamu'alaikum warahmatullahi wabarakatuh.</p>"
	}
	// 1 draft
	if _, err := letter("UND", "Bapak H. Sulaiman", "Undangan Peringatan Isra Mi'raj 1448 H", body("Kami mengundang Bapak untuk menghadiri peringatan Isra Mi'raj di Masjid Al-Hikmah."), -2, "ketua"); err != nil {
		return err
	}
	// 1 review
	rv, err := letter("PMH", "Lurah Sukamaju", "Permohonan Izin Penggunaan Halaman untuk Pasar Ramadan", body("Kami memohon izin penggunaan halaman masjid untuk pasar Ramadan selama bulan suci."), -1, "ketua", "bendahara")
	if err != nil {
		return err
	}
	if _, err := sec.call("POST", "/letters-out/"+rv+"/submit", nil); err != nil {
		return err
	}
	review := func(code, recipient, subject, text string, off int, signers ...string) (string, string, error) {
		id, err := letter(code, recipient, subject, body(text), off, signers...)
		if err != nil {
			return "", "", err
		}
		if _, err := sec.call("POST", "/letters-out/"+id+"/submit", nil); err != nil {
			return "", "", err
		}
		o, err := sec.obj("POST", "/letters-out/"+id+"/approve", nil)
		if err != nil {
			return "", "", err
		}
		doc, _ := o["document_id"].(string)
		if num, _ := o["number_text"].(string); num != "" {
			s.letterNos = append(s.letterNos, num)
		}
		return id, doc, nil
	}
	sign := func(role, doc string) error {
		c, err := s.as(role)
		if err != nil {
			return err
		}
		_, err = c.call("POST", "/documents/"+doc+"/sign", nil)
		return err
	}
	// 1 signing: menunggu TTD ke-2 (ketua sudah, bendahara belum)
	_, doc, err := review("PBR", "Seluruh Jamaah Masjid Al-Hikmah", "Pemberitahuan Jadwal Salat Tarawih dan Kajian Ramadan", "Kami memberitahukan bahwa jadwal salat tarawih dan kajian Ramadan telah ditetapkan.", -7, "ketua", "bendahara")
	if err != nil {
		return err
	}
	if err := sign("ketua", doc); err != nil {
		return err
	}
	// 2 published: alur TTD penuh
	pub := []struct{ code, to, subj, text string }{
		{"UND", "Ketua RW 05 Kelurahan Sukamaju", "Undangan Musyawarah Warga tentang Renovasi Masjid", "Kami mengundang Bapak untuk hadir pada musyawarah renovasi masjid bersama warga."},
		{"PMH", "Kepala SD Islam Terpadu Nurul Ilmi", "Permohonan Narasumber Pelatihan Imam Cilik", "Kami memohon kesediaan pihak sekolah mengirimkan pembina untuk pelatihan imam cilik."},
	}
	for i, p := range pub {
		_, doc, err := review(p.code, p.to, p.subj, p.text, -20+i*5, "ketua", "bendahara")
		if err != nil {
			return err
		}
		if err := sign("ketua", doc); err != nil {
			return err
		}
		if err := sign("bendahara", doc); err != nil {
			return err
		}
	}
	// 1 void: dibatalkan dalam proses TTD
	vid, _, err := review("PBR", "Pengurus RT 03", "Pemberitahuan Perubahan Jadwal Kerja Bakti", "Jadwal kerja bakti berubah menjadi hari Ahad pekan depan.", -4, "ketua", "sekretaris")
	if err != nil {
		return err
	}
	ketua, err := s.as("ketua")
	if err != nil {
		return err
	}
	_, err = ketua.call("POST", "/letters-out/"+vid+"/void", m{"reason": "Jadwal kerja bakti dibatalkan oleh kelurahan; surat diganti."})
	return err
}

func (s *seeder) documents() error {
	todo, err := s.empty(`SELECT count(*) FROM documents WHERE org_id=$1 AND kind='upload'`)
	if err != nil || !todo {
		return err
	}
	sec, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	mk := func(title, body string) []byte {
		out, e := s.d.PDF.HTMLToPDF(s.ctx, "<!doctype html><html lang=\"id\"><body style=\"font-family:serif;font-size:12pt\"><h2>"+title+"</h2>"+body+"</body></html>", pdf.Options{PageSize: "A4"})
		if err == nil {
			err = e
		}
		return out
	}
	up := func(title, cat, filename, mime string, data []byte) (string, error) {
		if err != nil {
			return "", err
		}
		o, e := sec.upload("POST", "/documents", map[string]string{"title": title, "category": cat}, filename, mime, data)
		if e != nil {
			return "", e
		}
		id, _ := o["id"].(string)
		return id, nil
	}
	if _, e := up("Notulen Rapat Pengurus Januari 2026", "laporan", "notulen-rapat-januari-2026.pdf", "application/pdf",
		mk("Notulen Rapat Pengurus", "<p>Rapat pengurus membahas program kerja 2026, anggaran Ramadan, dan jadwal kajian rutin.</p>")); e != nil {
		return e
	}
	signing, e := up("Surat Keputusan Susunan Pengurus 2026-2028", "keputusan", "sk-pengurus-2026-2028.pdf", "application/pdf",
		mk("Surat Keputusan Susunan Pengurus", "<p>Menetapkan susunan pengurus Takmir Masjid Al-Hikmah periode 2026-2028.</p>"))
	if e != nil {
		return e
	}
	signed, e := up("Perjanjian Kerja Sama Pengelolaan Kantin Masjid", "kontrak", "pks-kantin-masjid.pdf", "application/pdf",
		mk("Perjanjian Kerja Sama Pengelolaan Kantin", "<p>Perjanjian pengelolaan kantin masjid antara Takmir dan pengelola, berlaku satu tahun.</p>"))
	if e != nil {
		return e
	}
	if _, e := up("Daftar Inventaris Masjid 2026", "lainnya", "inventaris-masjid-2026.docx", "application/octet-stream", docxBytes("Daftar inventaris: karpet, pengeras suara, kipas angin, lemari buku.")); e != nil {
		return e
	}
	if err != nil {
		return err
	}
	startWith := func(id string, signers ...string) error {
		ids := make([]string, len(signers))
		for i, r := range signers {
			ids[i] = s.uid[r]
		}
		if _, e := sec.call("PUT", "/documents/"+id+"/signers", m{"signer_user_ids": ids}); e != nil {
			return e
		}
		_, e := sec.call("POST", "/documents/"+id+"/start-signing", nil)
		return e
	}
	if e := startWith(signing, "ketua", "sekretaris"); e != nil {
		return e
	}
	if e := startWith(signed, "ketua", "bendahara"); e != nil {
		return e
	}
	for _, r := range []string{"ketua", "bendahara"} {
		c, e := s.as(r)
		if e != nil {
			return e
		}
		if _, e := c.call("POST", "/documents/"+signed+"/sign", nil); e != nil {
			return e
		}
	}
	return nil
}

func (s *seeder) pages() error {
	todo, err := s.empty(`SELECT count(*) FROM public_pages WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	sec, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	pages := []struct{ slug, title, md string }{
		{"tentang-kami", "Tentang Kami", "# Masjid Al-Hikmah\n\nMasjid Al-Hikmah berdiri sejak 1998 di Kelurahan Sukamaju, Kota Bandung. Kami melayani ibadah, pendidikan, dan kegiatan sosial jamaah.\n\n## Visi\nMenjadi pusat ibadah dan pemberdayaan umat yang ramah bagi semua usia.\n\n## Misi\n- Menyelenggarakan ibadah yang khusyuk dan tertib\n- Menghidupkan kajian dan pendidikan Al-Qur'an\n- Membantu sesama melalui program sosial"},
		{"program", "Program", "# Program Masjid\n\n- **Kajian rutin** setiap pekan (subuh dan malam Ahad)\n- **TPA anak** setiap sore, Senin sampai Kamis\n- **Santunan yatim dan dhuafa** setiap bulan\n- **Ramadan**: tarawih, takjil bersama, dan zakat fitrah\n- **Qurban** tahunan"},
		{"kontak", "Kontak", "# Hubungi Kami\n\n**Alamat:** Jl. Merdeka No. 1, Kel. Sukamaju, Kec. Cibeunying, Kota Bandung\n\n**Telepon:** 022-7301234\n\n**Email:** info@alhikmah.test\n\nSekretariat buka setiap hari 08.00-20.00 WIB."},
	}
	for i, p := range pages {
		if _, err := sec.call("POST", "/pages", m{"slug": p.slug, "title": p.title, "content_md": p.md, "is_published": true, "show_in_nav": true, "sort_order": i}); err != nil {
			return err
		}
	}
	return nil
}

func (s *seeder) schedules() error {
	todo, err := s.empty(`SELECT count(*) FROM masjid_schedules WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	if err := s.loadMembers(); err != nil {
		return err
	}
	sec, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	petugas := []int{7, 8, 13, 14, 4, 6, 10, 15} // indeks anggota
	create := func(kind, prayer string, start time.Time, mins int, who int, topic string) (string, error) {
		body := m{"kind": kind, "prayer": prayer, "member_id": s.members[petugas[who%len(petugas)]],
			"starts_at": start.Format(time.RFC3339), "ends_at": start.Add(time.Duration(mins) * time.Minute).Format(time.RFC3339)}
		if topic != "" {
			body["topic"] = topic
		}
		return sec.id("POST", "/masjid/schedules", body)
	}
	var swapID string
	n := 0
	for d := 1; d <= 30; d++ {
		if _, err := create("imam", "maghrib", s.at(d, 18, 0), 30, n, ""); err != nil {
			return err
		}
		n++
		if d <= 7 {
			if _, err := create("imam", "subuh", s.at(d, 4, 35), 30, n+3, ""); err != nil {
				return err
			}
		}
		if s.day(d).Weekday() == time.Friday {
			if _, err := create("imam", "jumat", s.at(d, 11, 45), 75, n+1, ""); err != nil {
				return err
			}
			id, err := create("khatib", "jumat", s.at(d, 11, 45), 75, n+2, "Meneladani akhlak Rasulullah")
			if err != nil {
				return err
			}
			if swapID == "" {
				swapID = id
			}
			n++
		}
	}
	if swapID == "" {
		return nil
	}
	// 1 pertukaran petugas (riwayat): petugas awal berhalangan
	_, err = sec.call("POST", "/masjid/schedules/"+swapID+"/swap", m{"new_member_id": s.members[12], "reason": "Petugas awal berhalangan hadir karena sakit"})
	return err
}

func (s *seeder) kajian() error {
	todo, err := s.empty(`SELECT count(*) FROM masjid_kajian WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	sec, err := s.as("sekretaris")
	if err != nil {
		return err
	}
	type kj struct {
		title, speaker, cat, loc string
		off, h                   int
		poster                   bool
	}
	data := []kj{
		{"Tafsir Surat Al-Kahfi", "Ustaz Zainal Abidin", "Tafsir", "Ruang utama masjid", 3, 19, true},
		{"Fiqih Zakat dan Infaq", "Ustaz Syamsul Arifin", "Fiqih", "Ruang utama masjid", 8, 20, false},
		{"Kajian Subuh: Adab Bermuamalah", "Ustaz Bahrudin", "Akhlak", "Ruang utama masjid", 12, 5, true},
		{"Sirah Nabawiyah: Hijrah ke Madinah", "Ustaz Lukman Hakim", "Sirah", "Aula lantai 2", 19, 19, false},
		{"Kajian Muslimah: Keluarga Sakinah", "Ustazah Hj. Aminah", "Keluarga", "Aula lantai 2", 26, 9, false},
		{"Hadits Arbain: Niat dan Ikhlas", "Ustaz Zainal Abidin", "Hadits", "Ruang utama masjid", -6, 19, false},
		{"Tadabbur Juz 30 untuk Remaja", "Ustaz Bahrudin", "Al-Qur'an", "Serambi masjid", -13, 16, false},
		{"Kajian Subuh: Keutamaan Salat Berjamaah", "Ustaz Lukman Hakim", "Ibadah", "Ruang utama masjid", -20, 5, false},
	}
	attend := []int{85, 62, 110}
	colors := []color.NRGBA{{22, 101, 52, 255}, {30, 64, 120, 255}}
	pi := 0
	for i, k := range data {
		start := s.at(k.off, k.h, 0)
		body := m{"title": k.title, "speaker_name": k.speaker, "category": k.cat, "location": k.loc, "description": "Terbuka untuk umum. Mohon hadir tepat waktu.",
			"starts_at": start.Format(time.RFC3339), "ends_at": start.Add(90 * time.Minute).Format(time.RFC3339)}
		if k.off < 0 {
			body["status"] = "done"
		}
		id, err := sec.id("POST", "/masjid/kajian", body)
		if err != nil {
			return err
		}
		if k.off < 0 {
			if _, err := sec.call("PUT", "/masjid/kajian/"+id+"/attendance", m{"attendance_count": attend[i-5], "attendance_notes": "Jamaah memenuhi ruangan"}); err != nil {
				return err
			}
		}
		if k.poster {
			if _, err := sec.upload("PUT", "/masjid/kajian/"+id+"/poster", nil, "poster.png", "image/png", posterPNG(colors[pi])); err != nil {
				return err
			}
			pi++
		}
	}
	return nil
}

func (s *seeder) donors_() error {
	todo, err := s.empty(`SELECT count(*) FROM masjid_donors WHERE org_id=$1`)
	if err != nil {
		return err
	}
	var bend *client
	if todo {
		if bend, err = s.as("bendahara"); err != nil {
			return err
		}
	}
	if todo {
		for i, n := range donorNames {
			body := m{"name": n, "is_anonymous": i < 3}
			if i%2 == 0 {
				body["phone"] = fmt.Sprintf("0813%08d", 22100000+i*4321)
			}
			if i%3 == 1 {
				body["email"] = fmt.Sprintf("donatur%02d@mail.test", i+1)
			}
			if _, err := bend.call("POST", "/masjid/donors", body); err != nil {
				return err
			}
		}
	}
	rows, err := s.d.Pool.Query(s.ctx, `SELECT id::text FROM masjid_donors WHERE org_id=$1 AND deleted_at IS NULL ORDER BY created_at, id`, s.org.ID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		s.donors = append(s.donors, id)
	}
	rows.Close()

	todo, err = s.empty(`SELECT count(*) FROM masjid_donations WHERE org_id=$1`)
	if err != nil || !todo {
		return err
	}
	if bend == nil {
		if bend, err = s.as("bendahara"); err != nil {
			return err
		}
	}
	amounts := []int64{50000, 100000, 250000, 500000, 1000000, 2500000, 150000, 75000}
	methods := []string{"tunai", "transfer", "qris"}
	purposes := []string{"infaq", "sedekah", "zakat", "wakaf", "pembangunan", "infaq"}
	rec := func(i int, on time.Time) error {
		_, err := bend.call("POST", "/masjid/donations", m{"donor_id": s.donors[i%len(s.donors)], "amount": amounts[i%len(amounts)], "method": methods[i%3],
			"purpose": purposes[i%len(purposes)], "received_on": ymd(on), "note": "Donasi tercatat oleh bendahara"})
		return err
	}
	for i := 0; i < 24; i++ { // 3 bulan terakhir
		if err := rec(i, s.day(-88+i*3+i%2)); err != nil {
			return err
		}
	}
	for i := 0; i < 6; i++ { // Ramadan 2026 (rentang konfigurasi)
		if err := rec(24+i, time.Date(2026, 2, 20+i*4, 0, 0, 0, 0, s.loc)); err != nil {
			return err
		}
	}
	for i := 0; i < 4; i++ { // menunggu konfirmasi
		if _, err := bend.call("POST", "/masjid/donations", m{"donor_id": s.donors[3+i], "amount": amounts[i+2], "method": "transfer", "purpose": purposes[i],
			"due_on": ymd(s.day(2 + i)), "note": "Menunggu bukti transfer"}); err != nil {
			return err
		}
	}
	plans := []m{
		{"donor_id": s.donors[4], "amount": 200000, "frequency": "weekly", "day_of_week": 5, "start_on": ymd(s.day(3)), "purpose": "infaq"},
		{"donor_id": s.donors[5], "amount": 1000000, "frequency": "monthly", "day_of_month": 5, "start_on": ymd(s.day(20)), "purpose": "sedekah"},
	}
	for _, p := range plans {
		if _, err := bend.call("POST", "/masjid/donation-plans", p); err != nil {
			return err
		}
	}
	return nil
}

// cash: transaksi manual (saldo awal + Ramadan 2026 + 3 bulan terakhir); kas dari donasi sudah dibuat oleh service donasi.
func (s *seeder) cash() error {
	todo, err := s.empty(`SELECT count(*) FROM masjid_cash_transactions WHERE org_id=$1 AND source='manual'`)
	if err != nil || !todo {
		return err
	}
	bend, err := s.as("bendahara")
	if err != nil {
		return err
	}
	add := func(on time.Time, typ, cat string, amount int64, desc string) error {
		if on.After(s.now) {
			return nil
		}
		_, err := bend.call("POST", "/masjid/cash/transactions", m{"type": typ, "category": cat, "amount": amount, "occurred_on": ymd(on), "description": desc})
		return err
	}
	if err := add(time.Date(2026, 1, 1, 0, 0, 0, 0, s.loc), "in", "saldo_awal", 30000000, "Saldo awal kas tahun 2026"); err != nil {
		return err
	}
	// Ramadan 2026
	ram := []struct {
		d        int
		typ, cat string
		amt      int64
		desc     string
		month    time.Month
	}{
		{20, "in", "infaq_jumat", 1850000, "Infaq Jumat pekan pertama Ramadan", 2},
		{23, "out", "kegiatan", 1200000, "Konsumsi takjil bersama", 2},
		{27, "in", "donasi", 2000000, "Infaq tarawih pekan pertama", 2},
		{2, "out", "kegiatan", 1500000, "Konsumsi takjil bersama pekan kedua", 3},
		{6, "in", "infaq_jumat", 2100000, "Infaq Jumat pekan ketiga Ramadan", 3},
		{10, "out", "honor", 1000000, "Honor penceramah tarawih", 3},
		{14, "in", "zakat", 3500000, "Zakat fitrah dan maal terkumpul", 3},
		{17, "out", "sosial", 2000000, "Santunan dhuafa menjelang Idulfitri", 3},
	}
	for _, r := range ram {
		if err := add(time.Date(2026, r.month, r.d, 0, 0, 0, 0, s.loc), r.typ, r.cat, r.amt, r.desc); err != nil {
			return err
		}
	}
	// 3 bulan terakhir
	fri := 0
	for d := -88; d <= -1; d++ {
		t := s.day(d)
		switch {
		case t.Weekday() == time.Saturday:
			if err := add(t, "in", "donasi", int64(300000+(d%6+6)*35000), "Kotak amal pekanan"); err != nil {
				return err
			}
		case t.Weekday() == time.Wednesday && (d/7)%2 == 0:
			if err := add(t, "out", "operasional", int64(150000+(d%5+5)*10000), "Belanja kebutuhan harian masjid"); err != nil {
				return err
			}
		case t.Weekday() == time.Friday:
			fri++
			if err := add(t, "in", "infaq_jumat", int64(1200000+(fri%5)*180000), "Infaq Jumat"); err != nil {
				return err
			}
		case t.Day() == 3:
			if err := add(t, "out", "listrik_air", int64(1450000+(d%7)*20000), "Tagihan listrik dan air"); err != nil {
				return err
			}
		case t.Day() == 5:
			if err := add(t, "out", "honor", 1500000, "Honor marbot dan muadzin"); err != nil {
				return err
			}
		case t.Day() == 7:
			if err := add(t, "out", "kebersihan", 350000, "Perlengkapan kebersihan"); err != nil {
				return err
			}
		}
	}
	extra := []struct {
		off      int
		typ, cat string
		amt      int64
		desc     string
	}{
		{-80, "out", "operasional", 275000, "Perawatan pengeras suara"}, {-72, "in", "donasi", 1500000, "Donasi hamba Allah (tunai)"},
		{-66, "out", "operasional", 420000, "Penggantian lampu dan kabel"}, {-58, "in", "wakaf", 5000000, "Wakaf pembangunan tempat wudhu"},
		{-52, "out", "kegiatan", 950000, "Konsumsi pengajian akbar"}, {-47, "out", "sosial", 1000000, "Santunan anak yatim"},
		{-41, "in", "donasi", 750000, "Donasi jamaah"}, {-36, "out", "pembangunan", 3200000, "Material renovasi tempat wudhu"},
		{-30, "out", "operasional", 180000, "Alat tulis sekretariat"}, {-24, "in", "lainnya", 300000, "Hasil penjualan buku bekas"},
		{-19, "out", "pembangunan", 2750000, "Upah tukang renovasi tempat wudhu"}, {-15, "out", "kegiatan", 600000, "Peringatan Maulid"},
		{-11, "in", "wakaf", 2000000, "Wakaf Al-Qur'an dan rak buku"}, {-8, "out", "sosial", 800000, "Bantuan jamaah sakit"},
		{-4, "out", "lainnya", 125000, "Biaya administrasi bank"}, {-2, "in", "donasi", 500000, "Donasi QRIS pekan ini"},
	}
	for _, e := range extra {
		if err := add(s.day(e.off), e.typ, e.cat, e.amt, e.desc); err != nil {
			return err
		}
	}
	return nil
}

// notifications: pastikan tiap user punya beberapa notifikasi belum dibaca (selain yang dibuat alur surat/dokumen).
func (s *seeder) notifications() error {
	for _, u := range users {
		var n int
		if err := s.d.Pool.QueryRow(s.ctx, `SELECT count(*) FROM notifications WHERE org_id=$1 AND user_id=$2::uuid`, s.org.ID, s.uid[u.role]).Scan(&n); err != nil {
			return err
		}
		if n >= 3 {
			continue
		}
		titles := []string{"Selamat datang di Takmirin", "Rapat pengurus Jumat malam", "Kajian Subuh akhir pekan ini"}
		bodies := []string{"Akun Anda sudah aktif. Lengkapi profil Anda di menu Lainnya.", "Rapat pengurus dimulai pukul 20.00 WIB di sekretariat.", "Kajian Subuh dimulai pukul 05.00 WIB, jangan lupa hadir."}
		for i := n; i < 3; i++ {
			i := i
			uid, _ := uuid.Parse(s.uid[u.role])
			if err := s.d.Tx(s.ctx, func(tx pgx.Tx, _ *db.Queries) error {
				return notify.Create(s.ctx, tx, notify.Notification{OrgID: s.org.ID, UserID: uid, Type: "info", Title: titles[i], Body: bodies[i], Link: "/"})
			}); err != nil {
				return err
			}
		}
	}
	return nil
}
