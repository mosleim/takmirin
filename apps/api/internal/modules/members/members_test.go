package members_test

import (
	"bytes"
	"context"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/takmirin/api/internal/platform/testutil"
)

type memberBody struct {
	Data struct {
		ID        string  `json:"id"`
		FullName  string  `json:"full_name"`
		Phone     *string `json:"phone"`
		Email     *string `json:"email"`
		Address   *string `json:"address"`
		BirthDate *string `json:"birth_date"`
		PhotoURL  *string `json:"photo_url"`
		Positions []struct {
			Title string `json:"title"`
		} `json:"positions"`
	} `json:"data"`
}

func auditCount(t *testing.T, env *testutil.Env, entity, action string) int {
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`SELECT count(*) FROM audit_logs WHERE org_id=$1 AND entity_type=$2 AND action=$3`, env.OrgID, entity, action).Scan(&n))
	return n
}

func memberCount(t *testing.T, env *testutil.Env) int {
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM members WHERE org_id=$1 AND deleted_at IS NULL`, env.OrgID).Scan(&n))
	return n
}

func TestMembersRBAC(t *testing.T) {
	env := testutil.NewTestEnv(t)
	admin, _ := env.LoginAs("sekretaris")
	var m memberBody
	r := admin.POST("/members", map[string]any{"full_name": "Budi"})
	require.Equal(t, 201, r.Code, r.Body.String())
	r.JSON(t, &m)
	id := m.Data.ID
	other := "00000000-0000-0000-0000-000000000001"
	csv := []byte("nama_lengkap\nA\n")

	type call struct {
		name   string
		perm   string // read | write | import
		method string
		path   string
		body   any
		file   bool
	}
	calls := []call{
		{"listMembers", "read", "GET", "/members", nil, false},
		{"getMember", "read", "GET", "/members/" + id, nil, false},
		{"createMember", "write", "POST", "/members", map[string]any{"full_name": "Baru"}, false},
		{"updateMember", "write", "PATCH", "/members/" + id, map[string]any{"notes": "x"}, false},
		{"deleteMember", "write", "DELETE", "/members/" + other, nil, false},
		{"uploadMemberPhoto", "write", "PUT", "/members/" + other + "/photo", nil, true},
		{"downloadTemplate", "import", "GET", "/members/import/template", nil, false},
		{"previewImport", "import", "POST", "/members/import/preview", nil, true},
		{"commitImport", "import", "POST", "/members/import/commit", map[string]any{"import_token": other}, false},
	}
	allowed := map[string]map[string]bool{
		"super_admin": {"read": true, "write": true, "import": true},
		"ketua":       {"read": true, "write": true, "import": true},
		"sekretaris":  {"read": true, "write": true, "import": true},
		"bendahara":   {"read": true},
		"anggota":     {"read": true},
	}
	for role, perms := range allowed {
		c, _ := env.LoginAs(role)
		for _, k := range calls {
			var resp *testutil.Response
			if k.file {
				resp = c.Multipart(k.method, k.path, nil, "a.csv", "text/csv", csv)
			} else {
				resp = c.Do(k.method, k.path, k.body)
			}
			if !perms[k.perm] {
				testutil.AssertProblem(t, resp, http.StatusForbidden, "FORBIDDEN")
				continue
			}
			require.NotEqual(t, http.StatusForbidden, resp.Code, role+" "+k.name)
			require.Less(t, resp.Code, 500, role+" "+k.name+" "+resp.Body.String())
		}
	}
}

func TestMembersCRUD(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")

	r := c.POST("/members", map[string]any{"full_name": "Ahmad Fauzi", "member_no": "A-1", "phone": "081234567890", "email": "a@x.id",
		"address": "Jl. Mawar", "birth_date": "1990-05-01", "gender": "L"})
	require.Equal(t, 201, r.Code, r.Body.String())
	var m memberBody
	r.JSON(t, &m)
	id := m.Data.ID
	testutil.AssertProblem(t, c.POST("/members", map[string]any{"full_name": "Dup", "member_no": "A-1"}), 409, "CONFLICT")
	testutil.AssertProblem(t, c.POST("/members", map[string]any{"full_name": "X", "phone": "abc"}), 422, "VALIDATION_ERROR")

	// ubah: null mengosongkan, tidak dikirim = tetap
	r = c.PATCH("/members/"+id, map[string]any{"phone": nil, "full_name": "Ahmad F."})
	require.Equal(t, 200, r.Code, r.Body.String())
	m = memberBody{}
	r.JSON(t, &m)
	require.Nil(t, m.Data.Phone)
	require.Equal(t, "Ahmad F.", m.Data.FullName)
	require.NotNil(t, m.Data.Email)

	// pencarian, filter, sort
	c.POST("/members", map[string]any{"full_name": "Zaki", "status": "inactive", "phone": "08111111111"})
	var list struct {
		Data []struct {
			FullName string `json:"full_name"`
		} `json:"data"`
		Meta struct{ Total int } `json:"meta"`
	}
	r = c.GET("/members?q=0811&status=inactive&sort=-full_name")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &list)
	require.Len(t, list.Data, 1)
	require.Equal(t, "Zaki", list.Data[0].FullName)
	r = c.GET("/members?sort=-full_name")
	list.Data = nil
	r.JSON(t, &list)
	require.Equal(t, 2, list.Meta.Total)
	require.Equal(t, "Zaki", list.Data[0].FullName)
	testutil.AssertProblem(t, c.GET("/members?sort=phone"), 422, "VALIDATION_ERROR")

	// hapus: penugasan aktif -> 409; user aktif terhubung -> 409; bebas -> 204
	ctx := context.Background()
	var period, pos string
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO periods (org_id,name,start_date,end_date) VALUES ($1,'P','2024-01-01','2030-01-01') RETURNING id::text`, env.OrgID).Scan(&period))
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO positions (org_id,period_id,title) VALUES ($1,$2,'Ketua') RETURNING id::text`, env.OrgID, period).Scan(&pos))
	_, err := env.Pool.Exec(ctx, `INSERT INTO position_assignments (org_id,position_id,member_id,start_date) VALUES ($1,$2,$3,'2024-01-01')`, env.OrgID, pos, id)
	require.NoError(t, err)
	r = c.GET("/members/" + id)
	m = memberBody{}
	r.JSON(t, &m)
	require.Len(t, m.Data.Positions, 1)
	testutil.AssertProblem(t, c.DELETE("/members/"+id), 409, "CONFLICT")
	_, err = env.Pool.Exec(ctx, `UPDATE position_assignments SET end_date='2024-02-01' WHERE member_id=$1`, id)
	require.NoError(t, err)
	u := env.CreateUser("anggota")
	_, err = env.Pool.Exec(ctx, `UPDATE users SET member_id=$1 WHERE id=$2`, id, u.ID)
	require.NoError(t, err)
	testutil.AssertProblem(t, c.DELETE("/members/"+id), 409, "CONFLICT")
	_, err = env.Pool.Exec(ctx, `UPDATE users SET is_active=false WHERE id=$1`, u.ID)
	require.NoError(t, err)
	require.Equal(t, 204, c.DELETE("/members/"+id).Code)
	testutil.AssertProblem(t, c.GET("/members/"+id), 404, "NOT_FOUND")

	require.Equal(t, 2, auditCount(t, env, "member", "create"))
	require.Equal(t, 1, auditCount(t, env, "member", "update"))
	require.Equal(t, 1, auditCount(t, env, "member", "delete"))
}

func TestMemberFieldRestrictionForAnggota(t *testing.T) {
	env := testutil.NewTestEnv(t)
	sek, _ := env.LoginAs("sekretaris")
	r := sek.POST("/members", map[string]any{"full_name": "Rahasia", "phone": "081234567890", "email": "r@x.id", "address": "Jl", "birth_date": "1990-01-01", "member_no": "Z9", "notes": "n"})
	require.Equal(t, 201, r.Code)
	var m memberBody
	r.JSON(t, &m)

	ang, _ := env.LoginAs("anggota")
	for _, path := range []string{"/members/" + m.Data.ID, "/members"} {
		resp := ang.GET(path)
		require.Equal(t, 200, resp.Code)
		body := resp.Body.String()
		for _, secret := range []string{"081234567890", "r@x.id", "1990-01-01", "Z9"} {
			require.NotContains(t, body, secret, path)
		}
		require.Contains(t, body, "Rahasia")
	}
	// pencarian nomor telepon tidak boleh menjadi oracle bagi role anggota
	var list struct{ Meta struct{ Total int } }
	ang.GET("/members?q=0812").JSON(t, &list)
	require.Equal(t, 0, list.Meta.Total)
	sek.GET("/members?q=0812").JSON(t, &list)
	require.Equal(t, 1, list.Meta.Total)
}

func TestMemberPhoto(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	var m memberBody
	c.POST("/members", map[string]any{"full_name": "Foto"}).JSON(t, &m)
	path := "/members/" + m.Data.ID + "/photo"

	img := image.NewRGBA(image.Rect(0, 0, 1200, 800))
	for x := 0; x < 1200; x++ {
		for y := 0; y < 800; y++ {
			img.Set(x, y, color.RGBA{uint8(x), uint8(y), 50, 255})
		}
	}
	var pngBuf bytes.Buffer
	require.NoError(t, png.Encode(&pngBuf, img))
	r := c.Multipart("PUT", path, nil, "foto.png", "image/png", pngBuf.Bytes())
	require.Equal(t, 200, r.Code, r.Body.String())
	m = memberBody{}
	r.JSON(t, &m)
	require.NotNil(t, m.Data.PhotoURL)
	require.True(t, strings.HasPrefix(*m.Data.PhotoURL, "/api/v1/files/"))

	// berkas tersimpan sebagai JPEG <= 512 px
	dl := c.GET(strings.TrimPrefix(*m.Data.PhotoURL, "/api/v1"))
	require.Equal(t, 200, dl.Code)
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(dl.Body.Bytes()))
	require.NoError(t, err)
	require.Equal(t, 512, cfg.Width)
	require.Equal(t, 341, cfg.Height)

	// ganti foto: yang lama dihapus (soft)
	old := *m.Data.PhotoURL
	r = c.Multipart("PUT", path, nil, "foto2.png", "image/png", pngBuf.Bytes())
	require.Equal(t, 200, r.Code)
	m = memberBody{}
	r.JSON(t, &m)
	require.NotEqual(t, old, *m.Data.PhotoURL)
	testutil.AssertProblem(t, c.GET(strings.TrimPrefix(old, "/api/v1")), 404, "NOT_FOUND")

	// tipe salah (isi teks berlabel png) -> 415; terlalu besar -> 413
	testutil.AssertProblem(t, c.Multipart("PUT", path, nil, "x.png", "image/png", []byte("bukan gambar")), 415, "UNSUPPORTED_MEDIA")
	testutil.AssertProblem(t, c.Multipart("PUT", path, nil, "x.png", "image/png", append(pngBuf.Bytes(), make([]byte, 3<<20)...)), 413, "FILE_TOO_LARGE")
	testutil.AssertProblem(t, c.Multipart("PUT", "/members/00000000-0000-0000-0000-000000000001/photo", nil, "x.png", "image/png", pngBuf.Bytes()), 404, "NOT_FOUND")
}

func preview(t *testing.T, c *testutil.Client, data string) (int, string, map[string]any) {
	t.Helper()
	r := c.Multipart("POST", "/members/import/preview", nil, "anggota.csv", "text/csv", []byte(data))
	require.Equal(t, 200, r.Code, r.Body.String())
	var b struct {
		Data map[string]any `json:"data"`
	}
	r.JSON(t, &b)
	return int(b.Data["total_rows"].(float64)), b.Data["import_token"].(string), b.Data
}

func TestMemberImport(t *testing.T) {
	env := testutil.NewTestEnv(t)
	c, _ := env.LoginAs("sekretaris")
	c.POST("/members", map[string]any{"full_name": "Sudah Ada", "member_no": "A-001"})
	c.POST("/members", map[string]any{"full_name": "Dobel Telp", "phone": "081200000000"})

	// BOM + delimiter ';' + format tanggal ganda + header acak/besar-kecil; duplikat (no & nama+telp) dilewati
	csv := "\xef\xbb\xbfNAMA_LENGKAP;Telepon;no_anggota;tanggal_lahir;tanggal_bergabung;jenis_kelamin;status\n" +
		"Baru Satu;081211111111;B-1;17/08/1990;2020-01-15;l;aktif\n" +
		"Baru Dua;;B-2;1991-02-03;;P;nonaktif\n" +
		"Dup Nomor;;A-001;;;;\n" +
		"Dobel Telp;081200000000;;;;;\n"
	total, token, data := preview(t, c, csv)
	require.Equal(t, 4, total)
	require.EqualValues(t, 4, data["valid_rows"])
	require.EqualValues(t, 0, data["error_rows"])
	dups := 0
	for _, s := range data["sample"].([]any) {
		if s.(map[string]any)["duplicate"] == true {
			dups++
		}
	}
	require.Equal(t, 2, dups)

	r := c.POST("/members/import/commit", map[string]any{"import_token": token})
	require.Equal(t, 200, r.Code, r.Body.String())
	var res struct {
		Data struct{ Created, Skipped int }
	}
	r.JSON(t, &res)
	require.Equal(t, 2, res.Data.Created)
	require.Equal(t, 2, res.Data.Skipped)
	require.Equal(t, 4, memberCount(t, env))
	var bd string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT birth_date::text FROM members WHERE member_no='B-1'`).Scan(&bd))
	require.Equal(t, "1990-08-17", bd)
	require.Equal(t, 1, auditCount(t, env, "member_import", "import"))

	// impor ulang: semuanya duplikat
	_, token2, _ := preview(t, c, csv)
	r = c.POST("/members/import/commit", map[string]any{"import_token": token2})
	r.JSON(t, &res)
	require.Equal(t, 0, res.Data.Created)
	require.Equal(t, 4, res.Data.Skipped)

	// rollback: satu baris tidak valid -> 422, tidak ada yang tersimpan
	bad := "nama_lengkap,no_anggota,tanggal_lahir,email\nValid Baru,C-1,2000-01-01,\n,C-2,,\nTgl Salah,C-3,31/31/2000,bukan-email\n"
	_, tokenBad, d := preview(t, c, bad)
	require.EqualValues(t, 2, d["error_rows"])
	require.EqualValues(t, 1, d["valid_rows"])
	testutil.AssertProblem(t, c.POST("/members/import/commit", map[string]any{"import_token": tokenBad}), 422, "VALIDATION_ERROR")
	require.Equal(t, 4, memberCount(t, env))

	// header tanpa nama_lengkap -> 422 dan berkas dibersihkan
	rr := c.Multipart("POST", "/members/import/preview", nil, "x.csv", "text/csv", []byte("nama,telp\na,b\n"))
	testutil.AssertProblem(t, rr, 422, "VALIDATION_ERROR")
	// terlalu banyak baris
	var sb strings.Builder
	sb.WriteString("nama_lengkap\n")
	for i := 0; i < 5001; i++ {
		fmt.Fprintf(&sb, "N%d\n", i)
	}
	testutil.AssertProblem(t, c.Multipart("POST", "/members/import/preview", nil, "x.csv", "text/csv", []byte(sb.String())), 422, "VALIDATION_ERROR")
	// berkas non-CSV -> 415
	testutil.AssertProblem(t, c.Multipart("POST", "/members/import/preview", nil, "x.csv", "text/csv", []byte{0x00, 0x01, 0x02, 0xff}), 415, "UNSUPPORTED_MEDIA")

	// templat
	tr := c.GET("/members/import/template")
	require.Equal(t, 200, tr.Code)
	require.Contains(t, tr.Header().Get("Content-Type"), "text/csv")
	tot, _, _ := preview(t, c, tr.Body.String())
	require.Equal(t, 2, tot)
}

func TestMemberImportTokenScope(t *testing.T) {
	env := testutil.NewTestEnv(t)
	a, _ := env.LoginAs("sekretaris")
	_, token, _ := preview(t, a, "nama_lengkap\nOrang\n")

	// user lain di org yang sama tidak boleh memakai token
	b, _ := env.LoginAs("sekretaris")
	testutil.AssertProblem(t, b.POST("/members/import/commit", map[string]any{"import_token": token}), 403, "FORBIDDEN")
	// token bukan uuid / tak dikenal
	testutil.AssertProblem(t, a.POST("/members/import/commit", map[string]any{"import_token": "xyz"}), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, a.POST("/members/import/commit", map[string]any{"import_token": "00000000-0000-0000-0000-000000000001"}), 404, "NOT_FOUND")

	// berkas org lain (id sungguhan) -> 404
	orgB := env.CreateOrg("org-b")
	var fid string
	require.NoError(t, env.Pool.QueryRow(context.Background(),
		`INSERT INTO files (org_id, storage_key, original_name, mime_type, size_bytes, sha256, purpose) VALUES ($1,'k','a.csv','text/csv',1,'x','import_csv') RETURNING id::text`, orgB).Scan(&fid))
	testutil.AssertProblem(t, a.POST("/members/import/commit", map[string]any{"import_token": fid}), 404, "NOT_FOUND")

	// berkas milik sendiri tetapi bukan purpose import_csv -> 404
	var other struct{ Data struct{ ID string } }
	up := a.Multipart("POST", "/files", map[string]string{"purpose": "member_photo"}, "f.png", "image/png", tinyPNG(t))
	require.Equal(t, 201, up.Code, up.Body.String())
	up.JSON(t, &other)
	testutil.AssertProblem(t, a.POST("/members/import/commit", map[string]any{"import_token": other.Data.ID}), 404, "NOT_FOUND")
}

func tinyPNG(t *testing.T) []byte {
	var b bytes.Buffer
	require.NoError(t, png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 4, 4))))
	return b.Bytes()
}

func TestMembersIsolatedByOrg(t *testing.T) {
	env := testutil.NewTestEnv(t)
	orgB := env.CreateOrg("org-b")
	var idB string
	require.NoError(t, env.Pool.QueryRow(context.Background(), `INSERT INTO members (org_id, full_name, member_no) VALUES ($1,'Anggota B','X-1') RETURNING id::text`, orgB).Scan(&idB))
	c, _ := env.LoginAs("super_admin")
	testutil.AssertProblem(t, c.GET("/members/"+idB), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.PATCH("/members/"+idB, map[string]any{"notes": "x"}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, c.DELETE("/members/"+idB), 404, "NOT_FOUND")
	var list struct{ Meta struct{ Total int } }
	c.GET("/members?q=Anggota").JSON(t, &list)
	require.Equal(t, 0, list.Meta.Total)
	// nomor anggota yang sama di org lain bukan bentrok
	require.Equal(t, 201, c.POST("/members", map[string]any{"full_name": "A", "member_no": "X-1"}).Code)
}
