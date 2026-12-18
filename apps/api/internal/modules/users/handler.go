package users

import (
	"net/http"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/users/api"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
)

// Handler mengimplementasikan api.ServerInterface.
type Handler struct{ svc *Service }

// NewHandler membuat handler users.
func NewHandler(d *app.Deps) *Handler { return &Handler{svc: NewService(d)} }

var _ api.ServerInterface = (*Handler)(nil)

func toUser(u db.User) api.User {
	return api.User{
		CreatedAt: u.CreatedAt, Email: openapi_types.Email(u.Email), FullName: u.FullName,
		HasSignature: u.SignatureFileID != nil, Id: u.ID, IsActive: u.IsActive, LastLoginAt: u.LastLoginAt,
		MemberId: u.MemberID, Role: api.Role(u.Role), UpdatedAt: u.UpdatedAt,
	}
}

// ListUsers daftar user.
func (h *Handler) ListUsers(w http.ResponseWriter, r *http.Request, params api.ListUsersParams) {
	c, _ := pauth.FromContext(r.Context())
	page, limit := httpx.PageParams(r)
	rows, total, err := h.svc.List(r.Context(), c.OrgID, params, page, limit)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	out := make([]api.User, len(rows))
	for i, u := range rows {
		out[i] = toUser(u)
	}
	httpx.List(w, out, httpx.Meta{Page: page, Limit: limit, Total: int(total)})
}

// CreateUser membuat user.
func (h *Handler) CreateUser(w http.ResponseWriter, r *http.Request) {
	var req api.CreateUserRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	u, err := h.svc.Create(r.Context(), c, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.Created(w, toUser(u))
}

// GetUser satu user.
func (h *Handler) GetUser(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	u, err := h.svc.Get(r.Context(), c.OrgID, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toUser(u))
}

// UpdateUser ubah user.
func (h *Handler) UpdateUser(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	var req api.UpdateUserRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	u, err := h.svc.Update(r.Context(), c, id, req)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toUser(u))
}

// DeleteUser hapus (soft) user.
func (h *Handler) DeleteUser(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	if err := h.svc.Delete(r.Context(), c, id); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.NoContent(w)
}

// ResetUserPassword membuat sandi sementara.
func (h *Handler) ResetUserPassword(w http.ResponseWriter, r *http.Request, id api.IdPath) {
	c, _ := pauth.FromContext(r.Context())
	pw, err := h.svc.ResetPassword(r.Context(), c, id)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, api.TemporaryPassword{TemporaryPassword: pw})
}

// UpdateMyProfile ubah nama sendiri.
func (h *Handler) UpdateMyProfile(w http.ResponseWriter, r *http.Request) {
	var req api.UpdateMyProfileRequest
	if err := httpx.Bind(r, &req); err != nil {
		httpx.Fail(w, r, err)
		return
	}
	c, _ := pauth.FromContext(r.Context())
	u, err := h.svc.UpdateMyProfile(r.Context(), c, req.FullName)
	if err != nil {
		httpx.Fail(w, r, err)
		return
	}
	httpx.OK(w, toUser(u))
}
