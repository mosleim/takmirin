package members

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/google/uuid"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/members/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler members.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

// restricted: role anggota hanya boleh melihat id, full_name, photo_url, positions (OVERVIEW §7).
func restricted(c pauth.Claims) bool { return c.Role == "anggota" }

func nonEmpty(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func toMember(m db.Member, positions []api.MemberPositionBrief, restrict bool) api.Member {
	if positions == nil {
		positions = []api.MemberPositionBrief{}
	}
	out := api.Member{Id: m.ID, FullName: m.FullName, PhotoUrl: photoURL(m.PhotoFileID), Positions: positions}
	if restrict {
		return out
	}
	status := api.MemberStatus(m.Status)
	out.MemberNo = m.MemberNo
	if m.Gender != nil {
		g := api.Gender(*m.Gender)
		out.Gender = &g
	}
	out.BirthDate = apiDatePtr(m.BirthDate)
	out.Phone, out.Email, out.Address, out.Notes = nonEmpty(m.Phone), nonEmpty(m.Email), nonEmpty(m.Address), nonEmpty(m.Notes)
	out.JoinDate = apiDatePtr(m.JoinDate)
	out.Status = &status
	created, updated := m.CreatedAt, m.UpdatedAt
	out.CreatedAt, out.UpdatedAt = &created, &updated
	return out
}

func photoURL(id *uuid.UUID) *string {
	if id == nil {
		return nil
	}
	u := "/api/v1/files/" + id.String()
	return &u
}

// bindPresent men-decode body ke v sekaligus mengembalikan kunci yang hadir (membedakan `null` dari tidak dikirim).
func bindPresent(r *http.Request, v any) (map[string]json.RawMessage, error) {
	b, err := io.ReadAll(r.Body)
	if err != nil {
		return nil, httpx.Validation("Body JSON tidak valid")
	}
	if err := json.Unmarshal(b, v); err != nil {
		return nil, httpx.Validation("Body JSON tidak valid")
	}
	var keys map[string]json.RawMessage
	_ = json.Unmarshal(b, &keys)
	return keys, nil
}

// ListMembers daftar anggota dengan pencarian, filter, dan urutan.
func (h *Handler) ListMembers(w http.ResponseWriter, r *http.Request, params api.ListMembersParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, positions, total, err := h.svc.List(r.Context(), c, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.Member, len(rows))
	for i, m := range rows {
		out[i] = toMember(m, positions[m.ID], restricted(c))
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateMember membuat anggota.
func (h *Handler) CreateMember(w http.ResponseWriter, r *http.Request) {
	var req api.CreateMemberRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	m, err := h.svc.Create(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toMember(m, nil, false))
}

// GetMember satu anggota.
func (h *Handler) GetMember(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	m, positions, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toMember(m, positions, restricted(c)))
}

// UpdateMember ubah anggota; field nullable yang dikirim null dikosongkan.
func (h *Handler) UpdateMember(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateMemberRequest
	keys, err := bindPresent(r, &req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	m, positions, err := h.svc.Update(r.Context(), c, id, req, keys)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toMember(m, positions, false))
}

// DeleteMember soft delete.
func (h *Handler) DeleteMember(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// formFile membaca bagian multipart "file".
func formFile(r *http.Request) (io.ReadCloser, string, error) {
	if err := r.ParseMultipartForm(8 << 20); err != nil {
		return nil, "", httpx.Validation("Body multipart tidak valid")
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		return nil, "", httpx.Validation("Berkas wajib diisi", httpx.FieldError{Field: "file", Message: "Wajib diisi"})
	}
	return f, hdr.Filename, nil
}

// UploadMemberPhoto mengganti foto anggota.
func (h *Handler) UploadMemberPhoto(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	f, _, err := formFile(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defer f.Close()
	c, _ := pauth.FromContext(r.Context())
	m, positions, err := h.svc.UploadPhoto(r.Context(), c, id, f)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toMember(m, positions, false))
}

// DownloadMemberImportTemplate templat CSV contoh.
func (h *Handler) DownloadMemberImportTemplate(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="templat-anggota.csv"`)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(importTemplate())
}

// PreviewMemberImport menyimpan CSV dan mengembalikan pratinjau validasi.
func (h *Handler) PreviewMemberImport(w http.ResponseWriter, r *http.Request) {
	f, name, err := formFile(r)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	defer f.Close()
	c, _ := pauth.FromContext(r.Context())
	prev, err := h.svc.PreviewImport(r.Context(), c, name, f)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, prev)
}

// CommitMemberImport menjalankan impor dari token pratinjau.
func (h *Handler) CommitMemberImport(w http.ResponseWriter, r *http.Request) {
	var req api.CommitMemberImportRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	res, err := h.svc.CommitImport(r.Context(), c, req.ImportToken)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, res)
}
