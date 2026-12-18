package documents_test

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/color"
	"image/png"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"

	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/documents"
	"github.com/takmirin/api/internal/modules/documents/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/pdf"
	"github.com/takmirin/api/internal/platform/testutil"
)

const failTitle = "HOOKFAIL"

var (
	hookOnce  sync.Once
	hookMu    sync.Mutex
	completed = map[uuid.UUID]bool{}
	declined  = map[uuid.UUID]bool{}
)

func installHooks() {
	hookOnce.Do(func() {
		documents.RegisterCompletionHook(func(_ context.Context, _ pgx.Tx, d documents.Document) error {
			if d.Title == failTitle {
				return errors.New("hook gagal")
			}
			hookMu.Lock()
			completed[d.ID] = true
			hookMu.Unlock()
			return nil
		})
		documents.RegisterDeclinedHook(func(_ context.Context, _ pgx.Tx, d documents.Document) error {
			hookMu.Lock()
			declined[d.ID] = true
			hookMu.Unlock()
			return nil
		})
	})
}

func hookSeen(m map[uuid.UUID]bool, id uuid.UUID) bool {
	hookMu.Lock()
	defer hookMu.Unlock()
	return m[id]
}

type docResp struct{ Data api.Document }

func makePDF(t *testing.T, env *testutil.Env, text string) []byte {
	t.Helper()
	b, err := env.Deps.PDF.HTMLToPDF(context.Background(), "<html><body><p>"+text+"</p></body></html>", pdf.Options{})
	require.NoError(t, err)
	return b
}

func sigPNG(t *testing.T, w int) []byte {
	img := image.NewNRGBA(image.Rect(0, 0, w, 100))
	for x := 0; x < w; x += 7 {
		img.Set(x, 50, color.NRGBA{0, 0, 0, 255})
	}
	var buf bytes.Buffer
	require.NoError(t, png.Encode(&buf, img))
	return buf.Bytes()
}

type actor struct {
	c *testutil.Client
	u testutil.User
}

func login(env *testutil.Env, role string) actor {
	c, u := env.LoginAs(role)
	return actor{c, u}
}

func (a actor) uploadSignature(t *testing.T) {
	r := a.c.Multipart("PUT", "/users/me/signature", nil, "ttd.png", "image/png", sigPNG(t, 800))
	require.Equal(t, 200, r.Code, r.Body.String())
}

func upload(t *testing.T, c *testutil.Client, title string, data []byte, name, mime string) api.Document {
	r := c.Multipart("POST", "/documents", map[string]string{"title": title, "category": "umum"}, name, mime, data)
	require.Equal(t, 201, r.Code, r.Body.String())
	var d docResp
	r.JSON(t, &d)
	return d.Data
}

func (a actor) post(id uuid.UUID, op string, body any) *testutil.Response {
	return a.c.POST("/documents/"+id.String()+"/"+op, body)
}

func setupSigning(t *testing.T, env *testutil.Env, creator *testutil.Client, title string, signers ...actor) (api.Document, []byte) {
	pdfBytes := makePDF(t, env, title)
	d := upload(t, creator, title, pdfBytes, "a.pdf", "application/pdf")
	ids := make([]string, len(signers))
	for i, s := range signers {
		ids[i] = s.u.ID.String()
	}
	r := creator.PUT("/documents/"+d.Id.String()+"/signers", map[string]any{"signer_user_ids": ids})
	require.Equal(t, 200, r.Code, r.Body.String())
	r = creator.POST("/documents/"+d.Id.String()+"/start-signing", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
	var out docResp
	r.JSON(t, &out)
	require.Equal(t, api.DocumentStatus("signing"), out.Data.Status)
	require.NotNil(t, out.Data.LockedAt)
	return out.Data, pdfBytes
}

func getDoc(t *testing.T, c *testutil.Client, id uuid.UUID) api.Document {
	r := c.GET("/documents/" + id.String())
	require.Equal(t, 200, r.Code, r.Body.String())
	var d docResp
	r.JSON(t, &d)
	return d.Data
}

func TestFullSigningFlow(t *testing.T) {
	installHooks()
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a, b, c := login(env, "bendahara"), login(env, "ketua"), login(env, "sekretaris")
	for _, s := range []actor{a, b, c} {
		s.uploadSignature(t)
	}
	doc, orig := setupSigning(t, env, creator.c, "Surat Keputusan", a, b, c)
	id := doc.Id
	require.Len(t, doc.Signers, 3)

	// terkunci: ubah penandatangan & hapus -> DOCUMENT_LOCKED; trigger DB menolak update langsung
	testutil.AssertProblem(t, creator.c.PUT("/documents/"+id.String()+"/signers", map[string]any{"signer_user_ids": []string{a.u.ID.String()}}), 409, "DOCUMENT_LOCKED")
	testutil.AssertProblem(t, creator.c.DELETE("/documents/"+id.String()), 409, "DOCUMENT_LOCKED")
	_, err := env.Pool.Exec(context.Background(), `UPDATE documents SET title = 'x' WHERE id = $1`, id)
	require.Error(t, err)

	// giliran: B dan C belum boleh; non-penandatangan 403
	testutil.AssertProblem(t, b.post(id, "sign", nil), 409, "INVALID_STATE")
	testutil.AssertProblem(t, c.post(id, "sign", nil), 409, "INVALID_STATE")
	testutil.AssertProblem(t, b.post(id, "decline", map[string]string{"reason": "x"}), 409, "INVALID_STATE")
	testutil.AssertProblem(t, creator.post(id, "sign", nil), 403, "FORBIDDEN")

	// awaiting_my_signature hanya untuk yang sedang giliran
	var list struct{ Data []api.Document }
	a.c.GET("/documents?scope=awaiting_my_signature").JSON(t, &list)
	require.Len(t, list.Data, 1)
	b.c.GET("/documents?scope=awaiting_my_signature").JSON(t, &list)
	require.Len(t, list.Data, 0)

	r := a.post(id, "sign", nil)
	require.Equal(t, 200, r.Code, r.Body.String())
	testutil.AssertProblem(t, a.post(id, "sign", nil), 409, "INVALID_STATE")
	require.Equal(t, api.DocumentStatus("signing"), getDoc(t, creator.c, id).Status)
	require.Equal(t, 200, b.post(id, "sign", nil).Code)
	testutil.AssertProblem(t, creator.c.GET("/documents/"+id.String()+"/signed-file"), 404, "NOT_FOUND")
	r = c.post(id, "sign", nil)
	require.Equal(t, 200, r.Code, r.Body.String())

	done := getDoc(t, creator.c, id)
	require.Equal(t, api.DocumentStatus("signed"), done.Status)
	require.NotNil(t, done.SignedFileId)
	require.NotNil(t, done.CompletedAt)
	require.True(t, hookSeen(completed, id))
	for _, s := range done.Signers {
		require.Equal(t, api.SignatureStatus("signed"), s.Status)
		require.NotNil(t, s.DocSha256)
		require.Equal(t, done.FileSha256, *s.DocSha256)
	}

	// PDF hasil = asli + 1 halaman, hash cocok
	r = creator.c.GET("/documents/" + id.String() + "/signed-file")
	require.Equal(t, 200, r.Code)
	signed := r.Body.Bytes()
	origPages, err := pdf.PageCount(orig)
	require.NoError(t, err)
	pages, err := pdf.PageCount(signed)
	require.NoError(t, err)
	require.Equal(t, origPages+1, pages)
	require.Equal(t, *done.SignedSha256, sha(signed))
	r = creator.c.GET("/documents/" + id.String() + "/file")
	require.Equal(t, orig, r.Body.Bytes())

	// notifikasi ke pembuat & penandatangan berikutnya
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id = $1 AND type = 'document_signed'`, creator.u.ID).Scan(&n))
	require.Equal(t, 1, n)
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id = $1 AND type = 'document_sign_request'`, b.u.ID).Scan(&n))
	require.Equal(t, 1, n)

	// daftar tanda tangan
	var sl struct{ Data []api.DocumentSignature }
	creator.c.GET("/documents/"+id.String()+"/signatures").JSON(t, &sl)
	require.Len(t, sl.Data, 3)
	require.Equal(t, 1, sl.Data[0].StepOrder)

	// verifikasi publik
	anon := env.NewClient()
	var vr struct{ Data api.VerifyResult }
	r = anon.GET("/public/verify/" + done.VerifyCode)
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &vr)
	require.True(t, vr.Data.Valid)
	require.Len(t, *vr.Data.Signatures, 3)
	require.Equal(t, *done.SignedSha256, *vr.Data.SignedSha256)
	testutil.AssertProblem(t, anon.GET("/public/verify/AAAAAAAAAAAA"), 404, "NOT_FOUND")

	// audit tercatat (ketua boleh baca)
	var logs struct {
		Data []struct {
			Action  string `json:"action"`
			Summary string `json:"summary"`
		}
	}
	r = b.c.GET("/audit-logs?entity_type=document&entity_id=" + id.String() + "&action=sign")
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &logs)
	require.Len(t, logs.Data, 3)

	// berkas dirusak -> valid=false
	f, err := env.Deps.Q.GetFile(context.Background(), db.GetFileParams{OrgID: env.OrgID, ID: *done.SignedFileId})
	require.NoError(t, err)
	_, _, err = env.Deps.Storage.Put(context.Background(), f.StorageKey, strings.NewReader("rusak"))
	require.NoError(t, err)
	anon.GET("/public/verify/"+done.VerifyCode).JSON(t, &vr)
	require.False(t, vr.Data.Valid)
}

func TestCompletionHookErrorRollsBackLastSignature(t *testing.T) {
	installHooks()
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a, b := login(env, "bendahara"), login(env, "ketua")
	a.uploadSignature(t)
	b.uploadSignature(t)
	doc, _ := setupSigning(t, env, creator.c, failTitle, a, b)
	require.Equal(t, 200, a.post(doc.Id, "sign", nil).Code)
	r := b.post(doc.Id, "sign", nil)
	require.Equal(t, 500, r.Code, r.Body.String())
	after := getDoc(t, creator.c, doc.Id)
	require.Equal(t, api.DocumentStatus("signing"), after.Status)
	require.Nil(t, after.SignedFileId)
	require.Equal(t, api.SignatureStatus("pending"), after.Signers[1].Status)
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM files WHERE purpose = 'document_signed'`).Scan(&n))
	require.Zero(t, n)
}

func TestSignRequiresSignatureImage(t *testing.T) {
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a := login(env, "bendahara")
	doc, _ := setupSigning(t, env, creator.c, "Tanpa TTD", a)
	r := a.post(doc.Id, "sign", nil)
	testutil.AssertProblem(t, r, 409, "INVALID_STATE")
	require.Contains(t, r.Body.String(), "tanda tangan")
}

func TestDeclineStopsFlow(t *testing.T) {
	installHooks()
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a, b := login(env, "bendahara"), login(env, "ketua")
	b.uploadSignature(t)
	doc, _ := setupSigning(t, env, creator.c, "Ditolak", a, b)
	testutil.AssertProblem(t, a.post(doc.Id, "decline", map[string]string{"reason": "  "}), 422, "VALIDATION_ERROR")
	r := a.post(doc.Id, "decline", map[string]string{"reason": "Isi belum benar"})
	require.Equal(t, 200, r.Code, r.Body.String())
	d := getDoc(t, creator.c, doc.Id)
	require.Equal(t, api.DocumentStatus("declined"), d.Status)
	require.Equal(t, "Isi belum benar", *d.DeclinedReason)
	require.True(t, hookSeen(declined, doc.Id))
	testutil.AssertProblem(t, b.post(doc.Id, "sign", nil), 409, "INVALID_STATE")
	testutil.AssertProblem(t, creator.c.DELETE("/documents/"+doc.Id.String()), 409, "DOCUMENT_LOCKED")
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM notifications WHERE user_id = $1 AND type = 'document_declined'`, creator.u.ID).Scan(&n))
	require.Equal(t, 1, n)
	var vr struct{ Data api.VerifyResult }
	env.NewClient().GET("/public/verify/"+d.VerifyCode).JSON(t, &vr)
	require.False(t, vr.Data.Valid)
}

func TestNonPDFArchiveCannotStartSigning(t *testing.T) {
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a := login(env, "bendahara")
	d := upload(t, creator.c, "Foto", sigPNG(t, 100), "foto.png", "image/png")
	require.Equal(t, 200, creator.c.PUT("/documents/"+d.Id.String()+"/signers", map[string]any{"signer_user_ids": []string{a.u.ID.String()}}).Code)
	testutil.AssertProblem(t, creator.c.POST("/documents/"+d.Id.String()+"/start-signing", nil), 409, "INVALID_STATE")
	// tipe tak dikenal ditolak
	r := creator.c.Multipart("POST", "/documents", map[string]string{"title": "x", "category": "umum"}, "x.txt", "text/plain", []byte("halo"))
	testutil.AssertProblem(t, r, 415, "UNSUPPORTED_MEDIA")
	// draft tanpa penandatangan tidak bisa mulai; draft bisa dihapus
	d2 := upload(t, creator.c, "Kosong", makePDF(t, env, "k"), "k.pdf", "application/pdf")
	testutil.AssertProblem(t, creator.c.POST("/documents/"+d2.Id.String()+"/start-signing", nil), 409, "INVALID_STATE")
	require.Equal(t, 204, creator.c.DELETE("/documents/"+d2.Id.String()).Code)
	testutil.AssertProblem(t, creator.c.GET("/documents/"+d2.Id.String()), 404, "NOT_FOUND")
}

func TestSignerValidation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	d := upload(t, creator.c, "Validasi", makePDF(t, env, "v"), "v.pdf", "application/pdf")
	a := login(env, "bendahara")
	anggota := login(env, "anggota")
	orgB := env.CreateOrg("org-b")
	foreign := env.CreateUserIn(orgB, "sekretaris")
	put := func(ids ...string) *testutil.Response {
		return creator.c.PUT("/documents/"+d.Id.String()+"/signers", map[string]any{"signer_user_ids": ids})
	}
	testutil.AssertProblem(t, put(), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, put(a.u.ID.String(), a.u.ID.String()), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, put(anggota.u.ID.String()), 422, "VALIDATION_ERROR")
	testutil.AssertProblem(t, put(foreign.ID.String()), 422, "VALIDATION_ERROR")
	var seven []string
	for i := 0; i < 7; i++ {
		seven = append(seven, uuid.NewString())
	}
	testutil.AssertProblem(t, put(seven...), 422, "VALIDATION_ERROR")
	require.Equal(t, 200, put(a.u.ID.String()).Code)

	var cand struct{ Data []api.SignerCandidate }
	creator.c.GET("/signers/candidates").JSON(t, &cand)
	ids := map[uuid.UUID]bool{}
	for _, c := range cand.Data {
		ids[c.UserId] = true
	}
	require.True(t, ids[a.u.ID])
	require.False(t, ids[anggota.u.ID])
	require.False(t, ids[foreign.ID])
}

func TestTamperedOriginalBlocksSigning(t *testing.T) {
	env := testutil.NewTestEnv(t)
	creator := login(env, "sekretaris")
	a := login(env, "bendahara")
	a.uploadSignature(t)
	doc, _ := setupSigning(t, env, creator.c, "Diubah", a)
	f, err := env.Deps.Q.GetFile(context.Background(), db.GetFileParams{OrgID: env.OrgID, ID: doc.FileId})
	require.NoError(t, err)
	_, _, err = env.Deps.Storage.Put(context.Background(), f.StorageKey, strings.NewReader("lain"))
	require.NoError(t, err)
	testutil.AssertProblem(t, a.post(doc.Id, "sign", nil), 409, "DOCUMENT_LOCKED")
	var n int
	require.NoError(t, env.Pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_logs WHERE entity_id = $1 AND summary LIKE '%hash berkas asli tidak cocok%'`, doc.Id).Scan(&n))
	require.Equal(t, 1, n)
}

func TestMySignature(t *testing.T) {
	env := testutil.NewTestEnv(t)
	a := login(env, "bendahara")
	var info struct{ Data api.SignatureInfo }
	a.c.GET("/users/me/signature").JSON(t, &info)
	require.False(t, info.Data.HasSignature)
	testutil.AssertProblem(t, a.c.Multipart("PUT", "/users/me/signature", nil, "x.jpg", "image/jpeg", []byte("\xff\xd8\xff\xe0abc")), 415, "UNSUPPORTED_MEDIA")
	big := bytes.Repeat([]byte("a"), 301<<10)
	testutil.AssertProblem(t, a.c.Multipart("PUT", "/users/me/signature", nil, "x.png", "image/png", big), 413, "FILE_TOO_LARGE")
	r := a.c.Multipart("PUT", "/users/me/signature", nil, "ttd.png", "image/png", sigPNG(t, 900))
	require.Equal(t, 200, r.Code, r.Body.String())
	r.JSON(t, &info)
	require.True(t, info.Data.HasSignature)
	fid := uuid.MustParse((*info.Data.Url)[strings.LastIndex(*info.Data.Url, "/")+1:])
	f, err := env.Deps.Q.GetFile(context.Background(), db.GetFileParams{OrgID: env.OrgID, ID: fid})
	require.NoError(t, err)
	rc, err := env.Deps.Storage.Open(context.Background(), f.StorageKey)
	require.NoError(t, err)
	defer rc.Close()
	cfg, err := png.DecodeConfig(rc)
	require.NoError(t, err)
	require.Equal(t, 600, cfg.Width)
	// anggota tidak punya documents:sign
	m := login(env, "anggota")
	require.Equal(t, 403, m.c.Multipart("PUT", "/users/me/signature", nil, "ttd.png", "image/png", sigPNG(t, 100)).Code)
}

func TestRBACAndOrgIsolation(t *testing.T) {
	env := testutil.NewTestEnv(t)
	anggota, bendahara, sekretaris, ketua := login(env, "anggota"), login(env, "bendahara"), login(env, "sekretaris"), login(env, "ketua")
	testutil.AssertProblem(t, anggota.c.GET("/documents"), 403, "FORBIDDEN")
	require.Equal(t, 200, bendahara.c.GET("/documents").Code)
	r := bendahara.c.Multipart("POST", "/documents", map[string]string{"title": "x", "category": "umum"}, "a.pdf", "application/pdf", makePDF(t, env, "x"))
	testutil.AssertProblem(t, r, 403, "FORBIDDEN")
	testutil.AssertProblem(t, bendahara.c.GET("/signers/candidates"), 403, "FORBIDDEN")
	testutil.AssertProblem(t, sekretaris.c.GET("/audit-logs"), 403, "FORBIDDEN")
	require.Equal(t, 200, ketua.c.GET("/audit-logs").Code)

	// dokumen org lain tak terlihat
	ctx := context.Background()
	orgB := env.CreateOrg("org-b")
	f, err := env.Deps.Q.InsertFile(ctx, db.InsertFileParams{OrgID: orgB, StorageKey: "x/y", OriginalName: "a.pdf", MimeType: "application/pdf", SizeBytes: 1, Sha256: "00", Purpose: "document"})
	require.NoError(t, err)
	d, err := env.Deps.Q.InsertDocument(ctx, db.InsertDocumentParams{OrgID: orgB, Title: "Asing", Category: "umum", Kind: "upload", FileID: f.ID, FileSha256: "00", Status: "draft"})
	require.NoError(t, err)
	id := d.ID.String()
	testutil.AssertProblem(t, sekretaris.c.GET("/documents/"+id), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sekretaris.c.DELETE("/documents/"+id), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sekretaris.c.GET("/documents/"+id+"/file"), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sekretaris.c.PUT("/documents/"+id+"/signers", map[string]any{"signer_user_ids": []string{uuid.NewString()}}), 404, "NOT_FOUND")
	testutil.AssertProblem(t, sekretaris.c.POST("/documents/"+id+"/start-signing", nil), 404, "NOT_FOUND")
	testutil.AssertProblem(t, bendahara.c.POST("/documents/"+id+"/sign", nil), 404, "NOT_FOUND")
	var list struct{ Data []api.Document }
	sekretaris.c.GET("/documents").JSON(t, &list)
	require.Empty(t, list.Data)
	var logs struct{ Data []map[string]any }
	ketua.c.GET("/audit-logs?entity_id="+id).JSON(t, &logs)
	require.Empty(t, logs.Data)
}

func TestServiceAPIForLetterOut(t *testing.T) {
	installHooks()
	env := testutil.NewTestEnv(t)
	ctx := context.Background()
	a := login(env, "bendahara")
	a.uploadSignature(t)
	creator := login(env, "sekretaris")
	pdfBytes := makePDF(t, env, "surat")
	var letterID uuid.UUID
	require.NoError(t, env.Pool.QueryRow(ctx, `INSERT INTO letters_out (org_id, recipient, subject, letter_date) VALUES ($1, 'X', 'Y', now()) RETURNING id`, env.OrgID).Scan(&letterID))
	cctx := pauth.WithClaims(ctx, pauth.Claims{UserID: creator.u.ID, OrgID: env.OrgID, Role: "sekretaris"})
	svc := documents.NewService(env.Deps)

	var docID uuid.UUID
	require.NoError(t, env.Deps.Tx(cctx, func(tx pgx.Tx, q *db.Queries) error {
		f, err := q.InsertFile(ctx, db.InsertFileParams{OrgID: env.OrgID, StorageKey: "k/surat.pdf", OriginalName: "surat.pdf", MimeType: "application/pdf",
			SizeBytes: int64(len(pdfBytes)), Sha256: sha(pdfBytes), Purpose: "letter_pdf"})
		if err != nil {
			return err
		}
		_, _, err = env.Deps.Storage.Put(ctx, f.StorageKey, bytes.NewReader(pdfBytes))
		if err != nil {
			return err
		}
		doc, err := svc.CreateForLetterOut(cctx, tx, documents.CreateForLetterOutInput{OrgID: env.OrgID, CreatedBy: creator.u.ID,
			LetterOutID: letterID, Title: "Surat Keluar", FileID: f.ID, SignerIDs: []uuid.UUID{a.u.ID}})
		docID = doc.ID
		return err
	}))
	d := getDoc(t, creator.c, docID)
	require.Equal(t, api.DocumentKind("letter_out"), d.Kind)
	require.Equal(t, api.DocumentStatus("signing"), d.Status)
	require.NotNil(t, d.LockedAt)
	require.Equal(t, letterID, *d.SourceLetterOutId)

	// Cancel: declined + alasan, tanpa hook
	require.NoError(t, env.Deps.Tx(cctx, func(tx pgx.Tx, _ *db.Queries) error { return svc.Cancel(cctx, tx, docID, "void") }))
	d = getDoc(t, creator.c, docID)
	require.Equal(t, api.DocumentStatus("declined"), d.Status)
	require.Equal(t, "void", *d.DeclinedReason)
	require.False(t, hookSeen(declined, docID))
}

func sha(b []byte) string {
	return documents.SHA256Hex(b)
}
