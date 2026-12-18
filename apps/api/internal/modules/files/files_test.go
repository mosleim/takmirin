package files_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

var pdfBytes = []byte("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")

type fileBody struct {
	Data struct {
		ID       string `json:"id"`
		URL      string `json:"url"`
		MimeType string `json:"mime_type"`
		IsPublic bool   `json:"is_public"`
	} `json:"data"`
}

func TestUploadDownloadDelete(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")

	r := sek.Multipart("POST", "/files", map[string]string{"purpose": "document"}, "../../Surat <Edaran>.pdf", "application/octet-stream", pdfBytes)
	require.Equal(t, 201, r.Code, r.Body.String())
	var f fileBody
	r.JSON(t, &f)
	require.Equal(t, "application/pdf", f.Data.MimeType)
	require.False(t, f.Data.IsPublic)

	d := sek.GET("/files/" + f.Data.ID)
	require.Equal(t, 200, d.Code)
	require.Equal(t, pdfBytes, d.Body.Bytes())
	require.Equal(t, "nosniff", d.Header().Get("X-Content-Type-Options"))
	require.Contains(t, d.Header().Get("Cache-Control"), "private")
	require.Contains(t, d.Header().Get("Content-Disposition"), "Surat Edaran.pdf")
	require.NotContains(t, d.Header().Get("Content-Disposition"), "..")

	// bukan publik
	testutil.AssertProblem(t, env.NewClient().GET("/public/files/"+f.Data.ID), 404, "NOT_FOUND")
	// anggota tidak punya documents:read
	anggota, _ := env.LoginAs("anggota")
	testutil.AssertProblem(t, anggota.GET("/files/"+f.Data.ID), 403, "FORBIDDEN")
	// hapus: pembuat boleh; anggota tidak
	testutil.AssertProblem(t, anggota.DELETE("/files/"+f.Data.ID), 403, "FORBIDDEN")
	require.Equal(t, 204, sek.DELETE("/files/"+f.Data.ID).Code)
	testutil.AssertProblem(t, sek.GET("/files/"+f.Data.ID), 404, "NOT_FOUND")
}

func TestUploadRejections(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	anggota, _ := env.LoginAs("anggota")

	// mime palsu: header klien PDF tetapi isi bukan PDF
	testutil.AssertProblem(t, sek.Multipart("POST", "/files", map[string]string{"purpose": "document"}, "a.pdf", "application/pdf", []byte("MZ\x90\x00 executable")), 415, "UNSUPPORTED_MEDIA")
	svg := []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)
	testutil.AssertProblem(t, sek.Multipart("POST", "/files", map[string]string{"purpose": "poster"}, "a.png", "image/png", svg), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, sek.Multipart("POST", "/files", map[string]string{"purpose": "import_csv"}, "a.csv", "text/csv", svg), 415, "UNSUPPORTED_MEDIA")
	// tanpa izin purpose
	testutil.AssertProblem(t, anggota.Multipart("POST", "/files", map[string]string{"purpose": "document"}, "a.pdf", "application/pdf", pdfBytes), 403, "FORBIDDEN")
	// purpose buatan sistem
	testutil.AssertProblem(t, sek.Multipart("POST", "/files", map[string]string{"purpose": "letter_pdf"}, "a.pdf", "application/pdf", pdfBytes), 422, "VALIDATION_ERROR")
	// terlalu besar (signature maks 300 KB; sekretaris punya documents:sign)
	big := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 301<<10)...)
	testutil.AssertProblem(t, sek.Multipart("POST", "/files", map[string]string{"purpose": "signature"}, "s.png", "image/png", big), 413, "FILE_TOO_LARGE")
}

func TestCSVOwnerOnlyAndPublicFlag(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	ketua, _ := env.LoginAs("ketua")

	r := sek.Multipart("POST", "/files", map[string]string{"purpose": "import_csv"}, "anggota.csv", "text/csv", []byte("nama,telepon\nBudi,0812\n"))
	require.Equal(t, 201, r.Code, r.Body.String())
	var f fileBody
	r.JSON(t, &f)
	require.Equal(t, "text/csv", f.Data.MimeType)
	require.Equal(t, 200, sek.GET("/files/"+f.Data.ID).Code)
	testutil.AssertProblem(t, ketua.GET("/files/"+f.Data.ID), 403, "FORBIDDEN")

	poster := sek.Multipart("POST", "/files", map[string]string{"purpose": "poster", "is_public": "true"}, "p.png", "image/png", []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"))
	require.Equal(t, 201, poster.Code, poster.Body.String())
	var p fileBody
	poster.JSON(t, &p)
	require.True(t, p.Data.IsPublic)
	require.Equal(t, 200, env.NewClient().GET("/public/files/"+p.Data.ID).Code)

	// is_public diabaikan untuk purpose yang tidak boleh publik
	d := sek.Multipart("POST", "/files", map[string]string{"purpose": "document", "is_public": "true"}, "d.pdf", "application/pdf", pdfBytes)
	var df fileBody
	d.JSON(t, &df)
	require.False(t, df.Data.IsPublic)
}

func TestMemberPhotoNeverPublic(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	r := sek.Multipart("POST", "/files", map[string]string{"purpose": "member_photo", "is_public": "true"}, "f.png", "image/png", []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"))
	require.Equal(t, 201, r.Code, r.Body.String())
	var f fileBody
	r.JSON(t, &f)
	require.False(t, f.Data.IsPublic)
	testutil.AssertProblem(t, env.NewClient().GET("/public/files/"+f.Data.ID), 404, "NOT_FOUND")
}
