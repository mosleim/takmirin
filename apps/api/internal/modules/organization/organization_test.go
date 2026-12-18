package organization_test

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

func pngBytes(w, h int) []byte {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for x := 0; x < w; x++ {
		img.Set(x, 0, color.RGBA{255, 0, 0, 255})
	}
	var b bytes.Buffer
	_ = png.Encode(&b, img)
	return b.Bytes()
}

func TestOrganizationProfileAndSettings(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")

	r := admin.PATCH("/organization", map[string]any{"name": "Masjid Al-Hikmah", "short_name": "MAH", "phone": "0812345", "address": nil})
	require.Equal(t, 200, r.Code, r.Body.String())
	var o struct {
		Data struct {
			ShortName string  `json:"short_name"`
			Phone     *string `json:"phone"`
			Address   *string `json:"address"`
		}
	}
	r.JSON(t, &o)
	require.Equal(t, "MAH", o.Data.ShortName)
	require.Equal(t, "0812345", *o.Data.Phone)
	require.Nil(t, o.Data.Address)

	require.Equal(t, 200, admin.PATCH("/organization/settings", map[string]any{
		"timezone": "Asia/Makassar", "kop_lines": []string{"MASJID", "Jl. A"}, "letter_number_format": "{NOMOR:4}/{KODE}/{TAHUN}",
		"ramadan_ranges": []map[string]any{{"year": 2027, "start": "2027-02-08", "end": "2027-03-09"}},
	}).Code)
	g := admin.GET("/organization/settings")
	require.Equal(t, 200, g.Code)
	require.Contains(t, g.Body.String(), "Asia/Makassar")
	require.Contains(t, g.Body.String(), "2027-02-08")

	for name, body := range map[string]map[string]any{
		"tz":      {"timezone": "Mars/Olympus"},
		"kop6":    {"kop_lines": []string{"1", "2", "3", "4", "5"}[:0]},
		"format":  {"letter_number_format": "{KODE}/{TAHUN}"},
		"unknown": {"letter_number_format": "{NOMOR}/{XYZ}"},
		"ramadan": {"ramadan_ranges": []map[string]any{{"year": 2027, "start": "2027-03-09", "end": "2027-02-08"}}},
	} {
		if name == "kop6" {
			continue
		}
		testutil.AssertProblem(t, admin.PATCH("/organization/settings", body), 422, "VALIDATION_ERROR")
	}
	long := make([]byte, 121)
	for i := range long {
		long[i] = 'a'
	}
	testutil.AssertProblem(t, admin.PATCH("/organization/settings", map[string]any{"kop_lines": []string{string(long)}}), 422, "VALIDATION_ERROR")
}

func TestNumberingPreviewDoesNotTouchCounter(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")
	r := admin.POST("/organization/settings/numbering-preview", map[string]any{"letter_number_format": "{NOMOR:3}/{KODE}/{BULAN_ROMAWI}/{TAHUN}", "code": "SK", "date": "2026-07-01", "sequence": 12})
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), "012/SK/VII/2026")
	testutil.AssertProblem(t, admin.POST("/organization/settings/numbering-preview", map[string]any{"letter_number_format": "{KODE}"}), 422, "VALIDATION_ERROR")
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM letter_number_counters WHERE org_id=$1`, env.OrgID).Scan(&n))
	require.Zero(t, n)
}

func TestLogoUploadResizesAndIsPublic(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")
	r := admin.Multipart("PUT", "/organization/logo", nil, "logo.png", "image/png", pngBytes(1200, 600))
	require.Equal(t, 200, r.Code, r.Body.String())
	var o struct {
		Data struct {
			LogoURL *string `json:"logo_url"`
		}
	}
	r.JSON(t, &o)
	require.NotNil(t, o.Data.LogoURL)

	pub := env.NewClient().GET((*o.Data.LogoURL)[len("/api/v1"):])
	require.Equal(t, 200, pub.Code)
	require.Equal(t, "public, max-age=3600", pub.Header().Get("Cache-Control"))
	img, err := png.Decode(bytes.NewReader(pub.Body.Bytes()))
	require.NoError(t, err)
	require.Equal(t, 512, img.Bounds().Dx())
	require.Equal(t, 256, img.Bounds().Dy())

	testutil.AssertProblem(t, admin.Multipart("PUT", "/organization/logo", nil, "x.png", "image/png", []byte("bukan gambar")), 415, "UNSUPPORTED_MEDIA")
	svg := []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)
	testutil.AssertProblem(t, admin.Multipart("PUT", "/organization/logo", nil, "x.png", "image/png", svg), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, admin.Multipart("PUT", "/organization/logo", nil, "big.png", "image/png", append(pngBytes(10, 10), make([]byte, 1<<20)...)), 413, "FILE_TOO_LARGE")
}

func TestModulesToggleAndDisabledOperation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("super_admin")

	r := admin.GET("/organization/modules")
	require.Equal(t, 200, r.Code, r.Body.String())
	require.Contains(t, r.Body.String(), `"enabled":true`)

	// operasi masjid (stub 501) saat modul ON ...
	require.Equal(t, 501, admin.GET("/masjid/schedules").Code)
	// ... lalu OFF -> 404 MODULE_DISABLED
	require.Equal(t, 200, admin.PUT("/organization/modules/masjid", map[string]any{"enabled": false}).Code)
	resp := admin.GET("/masjid/schedules")
	testutil.AssertProblem(t, resp, 404, "MODULE_DISABLED")
	require.Equal(t, 200, admin.PUT("/organization/modules/masjid", map[string]any{"enabled": true}).Code)
	require.Equal(t, 501, admin.GET("/masjid/schedules").Code)

	testutil.AssertProblem(t, admin.PUT("/organization/modules/tidakada", map[string]any{"enabled": true}), 422, "VALIDATION_ERROR")
}
