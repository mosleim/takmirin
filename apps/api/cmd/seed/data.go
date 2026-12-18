package main

import (
	"archive/zip"
	"bytes"
	"image"
	"image/color"
	"image/png"
)

type person struct{ name, gender string }

// memberData 40 anggota; 0-3 punya akun (ketua, sekretaris, bendahara, anggota); 4-14 jabatan/petugas.
var memberData = []person{
	{"H. Ahmad Fauzi", "L"}, {"Siti Rahmawati", "P"}, {"Muhammad Yusuf", "L"}, {"Abdul Karim", "L"},
	{"H. Hasan Basri", "L"}, {"Nurul Hidayati", "P"}, {"Ridwan Maulana", "L"}, {"Ustaz Zainal Abidin", "L"},
	{"Ustaz Syamsul Arifin", "L"}, {"Dewi Fatmawati", "P"}, {"Agus Setiawan", "L"}, {"Siti Aminah", "P"},
	{"Hendra Gunawan", "L"}, {"Ustaz Bahrudin", "L"}, {"Ustaz Lukman Hakim", "L"}, {"Wahyu Hidayat", "L"},
	{"Fitriani Lestari", "P"}, {"Budi Santoso", "L"}, {"Rina Marlina", "P"}, {"Eko Prasetyo", "L"},
	{"Khoirul Anam", "L"}, {"Lilis Suryani", "P"}, {"Dedi Kurniawan", "L"}, {"Nur Azizah", "P"},
	{"Slamet Riyadi", "L"}, {"Yuli Astuti", "P"}, {"Taufik Hidayat", "L"}, {"Aisyah Putri", "P"},
	{"Rahmat Hidayat", "L"}, {"Sri Wahyuni", "P"}, {"Imam Prasetya", "L"}, {"Mutiara Sari", "P"},
	{"Joko Susilo", "L"}, {"Nina Kartika", "P"}, {"Fajar Ramadhan", "L"}, {"Halimah Tusadiah", "P"},
	{"Bambang Sutrisno", "L"}, {"Ratna Dewi", "P"}, {"Irfan Hakim", "L"}, {"Zulfa Mardhiyah", "P"},
}

type posSpec struct {
	title  string
	parent int // indeks di daftar, -1 = akar
	member int // indeks memberData
}

var positionData = []posSpec{
	{"Ketua Takmir", -1, 0}, {"Wakil Ketua", 0, 4}, {"Sekretaris", 0, 1}, {"Wakil Sekretaris", 2, 5},
	{"Bendahara", 0, 2}, {"Wakil Bendahara", 4, 6}, {"Seksi Ibadah", 1, 7}, {"Seksi Pendidikan", 1, 8},
	{"Seksi Humas", 2, 9}, {"Seksi Perlengkapan", 0, 10}, {"Seksi Sosial", 1, 11}, {"Seksi Remaja Masjid", 7, 12},
}

var donorNames = []string{
	"Bapak H. Sulaiman", "Ibu Hj. Fatimah", "Bapak Darmawan", "Ibu Kartini", "CV Berkah Jaya", "Toko Barokah",
	"Bapak Hartono", "Ibu Sri Mulyani", "Bapak Anwar Sadad", "Keluarga Besar H. Marzuki", "Alumni SMA 3 Angkatan 98", "Ibu Dra. Nurhasanah",
}

// pngImage membuat PNG sederhana (TTD, logo, poster) tanpa berkas aset.
func pngImage(w, h int, bg, fg color.NRGBA, draw func(img *image.NRGBA, fg color.NRGBA)) []byte {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, bg)
		}
	}
	draw(img, fg)
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}

// signaturePNG coretan tanda tangan (gelombang) pada latar transparan; seed dari index agar tiap orang berbeda.
func signaturePNG(seed int) []byte {
	return pngImage(600, 160, color.NRGBA{}, color.NRGBA{20, 30, 90, 255}, func(img *image.NRGBA, fg color.NRGBA) {
		for x := 20; x < 580; x++ {
			amp := 30 + seed*7
			y := 80 + int(float64(amp)*sinApprox(float64(x)/float64(18+seed*4)))
			for d := -1; d <= 1; d++ {
				if y+d >= 0 && y+d < 160 {
					img.SetNRGBA(x, y+d, fg)
				}
			}
		}
	})
}

// sinApprox sinus (deret Taylor setelah normalisasi) cukup untuk gambar dekoratif.
func sinApprox(x float64) float64 {
	const twoPi = 6.283185307179586
	x -= twoPi * float64(int(x/twoPi))
	if x > 3.141592653589793 {
		x -= twoPi
	}
	x3 := x * x * x
	return x - x3/6 + x3*x*x/120 - x3*x3*x/5040
}

func logoPNG() []byte {
	return pngImage(200, 200, color.NRGBA{}, color.NRGBA{22, 101, 52, 255}, func(img *image.NRGBA, fg color.NRGBA) {
		for y := 0; y < 200; y++ {
			for x := 0; x < 200; x++ {
				dx, dy := x-100, y-100
				if r := dx*dx + dy*dy; r < 95*95 && r > 70*70 || (r < 40*40 && dx > -10) {
					img.SetNRGBA(x, y, fg)
				}
			}
		}
	})
}

func posterPNG(c color.NRGBA) []byte {
	return pngImage(800, 1000, c, color.NRGBA{255, 255, 255, 255}, func(img *image.NRGBA, fg color.NRGBA) {
		for y := 120; y < 880; y += 40 {
			for x := 80; x < 720; x++ {
				if (y/40)%2 == 0 {
					img.SetNRGBA(x, y, fg)
					img.SetNRGBA(x, y+1, fg)
				}
			}
		}
	})
}

// docxBytes dokumen .docx minimal valid (zip dengan word/document.xml) untuk arsip non-PDF.
func docxBytes(text string) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	files := map[string]string{
		"[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
		"word/document.xml":   `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>` + text + `</w:t></w:r></w:p></w:body></w:document>`,
	}
	for _, n := range []string{"[Content_Types].xml", "word/document.xml"} {
		w, _ := zw.Create(n)
		_, _ = w.Write([]byte(files[n]))
	}
	_ = zw.Close()
	return buf.Bytes()
}
