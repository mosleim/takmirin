package kajian_test

import (
	"archive/zip"
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/platform/testutil"
)

type kajianResp struct {
	Data struct {
		ID              string  `json:"id"`
		Title           string  `json:"title"`
		Status          string  `json:"status"`
		PosterURL       *string `json:"poster_url"`
		AttendanceCount *int    `json:"attendance_count"`
		Materials       []struct {
			FileID string `json:"file_id"`
			Title  string `json:"title"`
			URL    string `json:"url"`
		} `json:"materials"`
	} `json:"data"`
}

func body(starts time.Time, extra map[string]any) map[string]any {
	b := map[string]any{"title": "Kajian Subuh", "speaker_name": "Ustadz Fulan", "starts_at": starts.Format(time.RFC3339)}
	for k, v := range extra {
		b[k] = v
	}
	return b
}

func create(t *testing.T, c *testutil.Client, starts time.Time, extra map[string]any) kajianResp {
	t.Helper()
	r := c.POST("/masjid/kajian", body(starts, extra))
	require.Equal(t, 201, r.Code, r.Body.String())
	var k kajianResp
	r.JSON(t, &k)
	return k
}

func pngBytes(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for x := 0; x < w; x += 7 {
		for y := 0; y < h; y += 5 {
			img.Set(x, y, color.RGBA{R: uint8(x), G: uint8(y), B: 90, A: 255})
		}
	}
	var buf bytes.Buffer
	_ = png.Encode(&buf, img)
	return buf.Bytes()
}

func pptxBytes(withPresentation bool) []byte {
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	names := []string{"[Content_Types].xml"}
	if withPresentation {
		names = append(names, "ppt/presentation.xml")
	}
	for _, n := range names {
		w, _ := zw.Create(n)
		_, _ = w.Write([]byte("<x/>"))
	}
	_ = zw.Close()
	return buf.Bytes()
}

func count(t *testing.T, env *testutil.Env, q string, args ...any) int {
	t.Helper()
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), q, args...).Scan(&n))
	return n
}

func TestCRUDRBACAndModuleOff(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	reader, _ := env.LoginAs("anggota")
	future := time.Now().Add(48 * time.Hour)

	testutil.AssertProblem(t, reader.POST("/masjid/kajian", body(future, nil)), 403, "FORBIDDEN")
	testutil.AssertProblem(t, admin.POST("/masjid/kajian", body(future, map[string]any{"title": "   "})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/kajian", body(future, map[string]any{"ends_at": future.Add(-time.Hour).Format(time.RFC3339)})), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, admin.POST("/masjid/kajian", body(future, map[string]any{"speaker_member_id": uuid.NewString()})), 422, "VALIDATION_ERROR")

	k := create(t, admin, future, map[string]any{"category": "Fikih", "location": "Aula"})
	require.Equal(t, "scheduled", k.Data.Status)
	require.Empty(t, k.Data.Materials)
	other := create(t, admin, future.Add(24*time.Hour), map[string]any{"title": "Tafsir Jumat", "speaker_name": "Ustadz Lain"})

	require.Equal(t, 200, reader.GET("/masjid/kajian/"+k.Data.ID).Code)
	require.Equal(t, 200, reader.GET("/masjid/kajian").Code)
	testutil.AssertProblem(t, reader.PATCH("/masjid/kajian/"+k.Data.ID, map[string]any{"title": "x"}), 403, "FORBIDDEN")
	testutil.AssertProblem(t, reader.DELETE("/masjid/kajian/"+k.Data.ID), 403, "FORBIDDEN")
	testutil.AssertProblem(t, reader.PUT("/masjid/kajian/"+k.Data.ID+"/attendance", map[string]any{"attendance_count": 3}), 403, "FORBIDDEN")

	// filter
	r := admin.GET("/masjid/kajian?q=tafsir")
	require.Contains(t, r.Body.String(), `"total":1`)
	r = admin.GET("/masjid/kajian?q=ustadz%20lain")
	require.Contains(t, r.Body.String(), `"total":1`)
	r = admin.GET("/masjid/kajian?status=done")
	require.Contains(t, r.Body.String(), `"total":0`)
	d := future.Add(24 * time.Hour).In(time.FixedZone("WIB", 7*3600)).Format("2006-01-02")
	r = admin.GET("/masjid/kajian?from=" + d + "&to=" + d)
	require.Contains(t, r.Body.String(), `"total":1`)
	require.Contains(t, r.Body.String(), other.Data.ID)
	testutil.AssertProblem(t, admin.GET("/masjid/kajian?sort=hack"), 422, "VALIDATION_ERROR")

	// ubah
	r = admin.PATCH("/masjid/kajian/"+k.Data.ID, map[string]any{"title": "Judul Baru", "status": "cancelled"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var up kajianResp
	r.JSON(t, &up)
	require.Equal(t, "Judul Baru", up.Data.Title)
	require.Equal(t, "cancelled", up.Data.Status)
	testutil.AssertProblem(t, admin.PATCH("/masjid/kajian/"+k.Data.ID, map[string]any{"title": " "}), 422, "VALIDATION_ERROR")

	require.Equal(t, 204, admin.DELETE("/masjid/kajian/"+other.Data.ID).Code)
	testutil.AssertProblem(t, admin.GET("/masjid/kajian/"+other.Data.ID), 404, "NOT_FOUND")
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='kajian' AND action='delete'`))
	require.Equal(t, 2, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='kajian' AND action='create'`))

	// org lain
	orgB := env.CreateOrg("org-b", "masjid")
	rowB, err := env.Deps.Q.CreateKajian(context.Background(), db.CreateKajianParams{OrgID: orgB, Title: "Kajian B", SpeakerName: "B", StartsAt: future, Status: "scheduled"})
	require.NoError(t, err)
	testutil.AssertProblem(t, admin.GET("/masjid/kajian/"+rowB.ID.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.PATCH("/masjid/kajian/"+rowB.ID.String(), map[string]any{"title": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.DELETE("/masjid/kajian/"+rowB.ID.String()), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.PUT("/masjid/kajian/"+rowB.ID.String()+"/attendance", map[string]any{"attendance_count": 1}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.Multipart("PUT", "/masjid/kajian/"+rowB.ID.String()+"/poster", nil, "p.png", "image/png", pngBytes(10, 10)), 404, "NOT_FOUND")
	testutil.AssertProblem(t, admin.Multipart("POST", "/masjid/kajian/"+rowB.ID.String()+"/materials", map[string]string{"title": "m"}, "a.pdf", "application/pdf", []byte("%PDF-1.4 x")), 404, "NOT_FOUND")
	require.NotContains(t, admin.GET("/masjid/kajian").Body.String(), "Kajian B")

	// modul OFF
	anon := env.NewClient()
	env.CreateOrg("org-off")
	_, err = env.Deps.Q.SetEnabledModules(context.Background(), db.SetEnabledModulesParams{OrgID: env.OrgID, EnabledModules: []string{}})
	require.NoError(t, err)
	env.Deps.Modules.Invalidate(env.OrgID)
	id := k.Data.ID
	for _, resp := range []*testutil.Response{
		admin.GET("/masjid/kajian"),
		admin.POST("/masjid/kajian", body(future, nil)),
		admin.GET("/masjid/kajian/" + id),
		admin.PATCH("/masjid/kajian/"+id, map[string]any{"title": "x"}),
		admin.DELETE("/masjid/kajian/" + id),
		admin.PUT("/masjid/kajian/"+id+"/attendance", map[string]any{"attendance_count": 1}),
		admin.Multipart("PUT", "/masjid/kajian/"+id+"/poster", nil, "p.png", "image/png", pngBytes(10, 10)),
		admin.Multipart("POST", "/masjid/kajian/"+id+"/materials", map[string]string{"title": "m"}, "a.pdf", "application/pdf", []byte("%PDF-1.4 x")),
		admin.DELETE("/masjid/kajian/" + id + "/materials/" + uuid.NewString()),
		anon.GET("/public/al-hikmah/masjid/kajian"),
		anon.GET("/public/org-off/masjid/kajian"),
	} {
		testutil.AssertProblem(t, resp, 404, "MODULE_DISABLED")
	}
}

func TestAttendanceOnlyAfterStart(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	future := create(t, admin, time.Now().Add(24*time.Hour), nil)
	past := create(t, admin, time.Now().Add(-2*time.Hour), nil)

	testutil.AssertProblem(t, admin.PUT("/masjid/kajian/"+future.Data.ID+"/attendance", map[string]any{"attendance_count": 10}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, admin.PUT("/masjid/kajian/"+past.Data.ID+"/attendance", map[string]any{"attendance_count": -1}), 422, "VALIDATION_ERROR")
	r := admin.PUT("/masjid/kajian/"+past.Data.ID+"/attendance", map[string]any{"attendance_count": 42, "attendance_notes": "Ramai"})
	require.Equal(t, 200, r.Code, r.Body.String())
	var k kajianResp
	r.JSON(t, &k)
	require.Equal(t, "done", k.Data.Status)
	require.Equal(t, 42, *k.Data.AttendanceCount)
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM masjid_kajian WHERE id=$1 AND status='done' AND attendance_count=42 AND attendance_notes='Ramai'`, past.Data.ID))

	// dibatalkan tidak dapat dicatat
	cancelled := create(t, admin, time.Now().Add(-3*time.Hour), map[string]any{"status": "cancelled"})
	testutil.AssertProblem(t, admin.PUT("/masjid/kajian/"+cancelled.Data.ID+"/attendance", map[string]any{"attendance_count": 5}), 409, "INVALID_STATE")
}

func TestPosterResizeValidationAndPublicAccess(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	anon := env.NewClient()
	k := create(t, admin, time.Now().Add(24*time.Hour), nil)
	path := "/masjid/kajian/" + k.Data.ID + "/poster"

	// terlalu besar (413), bukan gambar (415), kosong (422)
	testutil.AssertProblem(t, admin.Multipart("PUT", path, nil, "p.png", "image/png", append(pngBytes(10, 10), bytes.Repeat([]byte{0}, 3<<20)...)), 413, "FILE_TOO_LARGE")
	testutil.AssertProblem(t, admin.Multipart("PUT", path, nil, "p.png", "image/png", []byte("bukan gambar")), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, admin.Multipart("PUT", path, nil, "p.png", "image/png", []byte("<svg xmlns='http://www.w3.org/2000/svg'/>")), 415, "UNSUPPORTED_MEDIA")

	r := admin.Multipart("PUT", path, nil, "poster.png", "image/png", pngBytes(2000, 1000))
	require.Equal(t, 200, r.Code, r.Body.String())
	var up kajianResp
	r.JSON(t, &up)
	require.NotNil(t, up.Data.PosterURL)
	require.True(t, strings.HasPrefix(*up.Data.PosterURL, "/api/v1/public/files/"))
	pub := anon.GET(strings.TrimPrefix(*up.Data.PosterURL, "/api/v1"))
	require.Equal(t, 200, pub.Code)
	cfg, _, err := image.DecodeConfig(bytes.NewReader(pub.Body.Bytes()))
	require.NoError(t, err)
	require.Equal(t, 1280, cfg.Width)
	require.Equal(t, 640, cfg.Height)

	// ganti poster: berkas lama tidak lagi tersedia
	oldURL := *up.Data.PosterURL
	r = admin.Multipart("PUT", path, nil, "baru.png", "image/png", pngBytes(300, 200))
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &up)
	require.NotEqual(t, oldURL, *up.Data.PosterURL)
	testutil.AssertProblem(t, anon.GET(strings.TrimPrefix(oldURL, "/api/v1")), 404, "NOT_FOUND")
	require.Equal(t, 200, anon.GET(strings.TrimPrefix(*up.Data.PosterURL, "/api/v1")).Code)
}

func TestMaterials(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	reader, _ := env.LoginAs("anggota")
	anon := env.NewClient()
	k := create(t, admin, time.Now().Add(24*time.Hour), nil)
	base := "/masjid/kajian/" + k.Data.ID
	add := func(title, name, ct string, data []byte) *testutil.Response {
		return admin.Multipart("POST", base+"/materials", map[string]string{"title": title}, name, ct, data)
	}

	testutil.AssertProblem(t, reader.Multipart("POST", base+"/materials", map[string]string{"title": "m"}, "a.pdf", "application/pdf", []byte("%PDF-1.4 x")), 403, "FORBIDDEN")
	testutil.AssertProblem(t, add("", "a.pdf", "application/pdf", []byte("%PDF-1.4 x")), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, add("m", "a.exe", "application/pdf", []byte("MZ\x90\x00 binary")), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, add("m", "a.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", pptxBytes(false)), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, add("m", "besar.pdf", "application/pdf", append([]byte("%PDF-1.4 "), bytes.Repeat([]byte{'a'}, 20<<20)...)), 413, "FILE_TOO_LARGE")

	r := add("Slide Pekan 1", "slide.pptx", "application/octet-stream", pptxBytes(true))
	require.Equal(t, 201, r.Code, r.Body.String())
	r = add("Ringkasan", "ringkasan.pdf", "application/pdf", []byte("%PDF-1.4 isi"))
	require.Equal(t, 201, r.Code, r.Body.String())
	var got kajianResp
	r.JSON(t, &got)
	require.Len(t, got.Data.Materials, 2)
	require.Equal(t, "Slide Pekan 1", got.Data.Materials[0].Title)

	// materi privat: pengguna berizin bisa mengunduh, publik tidak
	fileURL := strings.TrimPrefix(got.Data.Materials[1].URL, "/api/v1")
	require.Equal(t, 200, reader.GET(fileURL).Code)
	testutil.AssertProblem(t, anon.GET("/public"+fileURL), 404, "NOT_FOUND")
	require.Equal(t, 0, count(t, env, `SELECT count(*) FROM files WHERE purpose='kajian_material' AND is_public`))

	// maks 20 materi
	for i := 3; i <= 20; i++ {
		require.Equal(t, 201, add("m", "x.pdf", "application/pdf", []byte("%PDF-1.4 x")).Code)
	}
	testutil.AssertProblem(t, add("m21", "x.pdf", "application/pdf", []byte("%PDF-1.4 x")), 422, "VALIDATION_ERROR")

	// hapus
	fid := got.Data.Materials[0].FileID
	require.Equal(t, 204, admin.DELETE(base+"/materials/"+fid).Code)
	testutil.AssertProblem(t, admin.DELETE(base+"/materials/"+fid), 404, "NOT_FOUND")
	var after kajianResp
	admin.GET(base).JSON(t, &after)
	require.Len(t, after.Data.Materials, 19)
	require.Equal(t, 1, count(t, env, `SELECT count(*) FROM audit_logs WHERE entity_type='kajian' AND summary LIKE 'Menghapus materi%'`))
}

func TestPublicKajianListing(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	anon := env.NewClient()
	now := time.Now()

	soon := create(t, admin, now.Add(24*time.Hour), map[string]any{"title": "Segera"})
	_ = create(t, admin, now.Add(72*time.Hour), map[string]any{"title": "Nanti"})
	_ = create(t, admin, now.Add(48*time.Hour), map[string]any{"title": "Dibatalkan", "status": "cancelled"})
	for i := 0; i < 22; i++ { // 22 selesai: hanya 20 terakhir tampil
		create(t, admin, now.Add(-time.Duration(i+1)*24*time.Hour), map[string]any{"title": "Selesai", "status": "done"})
	}
	require.Equal(t, 200, admin.Multipart("PUT", "/masjid/kajian/"+soon.Data.ID+"/poster", nil, "p.png", "image/png", pngBytes(50, 50)).Code)
	require.Equal(t, 201, admin.Multipart("POST", "/masjid/kajian/"+soon.Data.ID+"/materials", map[string]string{"title": "Rahasia Materi"}, "a.pdf", "application/pdf", []byte("%PDF-1.4 x")).Code)

	var list struct {
		Data []struct {
			Title     string  `json:"title"`
			Status    string  `json:"status"`
			PosterURL *string `json:"poster_url"`
		} `json:"data"`
		Meta struct{ Total, Page, Limit int }
	}
	r := anon.GET("/public/al-hikmah/masjid/kajian?limit=100")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &list)
	require.Equal(t, 22, list.Meta.Total) // 2 mendatang + 20 selesai
	require.Equal(t, "Segera", list.Data[0].Title)
	require.Equal(t, "Nanti", list.Data[1].Title)
	require.NotNil(t, list.Data[0].PosterURL)
	require.Equal(t, "done", list.Data[2].Status)
	require.NotContains(t, r.Body.String(), "Dibatalkan")
	require.NotContains(t, r.Body.String(), "Rahasia Materi")
	require.NotContains(t, r.Body.String(), "materials")
	require.Equal(t, "public, max-age=60", r.Header().Get("Cache-Control"))

	r = anon.GET("/public/al-hikmah/masjid/kajian?limit=5&page=5")
	require.Equal(t, 200, r.Code)
	r.JSON(t, &list)
	require.Len(t, list.Data, 2) // halaman 5 dari 22 item (5 per halaman)
	testutil.AssertProblem(t, anon.GET("/public/tidak-ada/masjid/kajian"), 404, "NOT_FOUND")
}
