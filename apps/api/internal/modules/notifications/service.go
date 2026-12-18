package notifications

import (
	"context"
	"net/url"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/takmirin/api/internal/app"
	db "github.com/takmirin/api/internal/db/gen"
	"github.com/takmirin/api/internal/modules/notifications/api"
	"github.com/takmirin/api/internal/platform/audit"
	pauth "github.com/takmirin/api/internal/platform/auth"
	"github.com/takmirin/api/internal/platform/httpx"
	"github.com/takmirin/api/internal/platform/push"
)

// Service notifikasi in-app dan langganan Web Push; semua operasi terbatas pada user sendiri.
type Service struct {
	d    *app.Deps
	push *push.Service
}

// NewService membuat Service. Kunci VAPID wajib ada di luar dev (gagal cepat saat start).
func NewService(d *app.Deps) (*Service, error) {
	p, err := push.Default(d.Cfg, d.Log)
	if err != nil {
		return nil, err
	}
	return &Service{d: d, push: p}, nil
}

func toNotification(n db.Notification) api.Notification {
	return api.Notification{Body: n.Body, CreatedAt: n.CreatedAt, Id: n.ID, Link: n.Link, ReadAt: n.ReadAt, Title: n.Title, Type: n.Type}
}

// List notifikasi user (terbaru dulu).
func (s *Service) List(ctx context.Context, c pauth.Claims, unreadOnly bool, page, limit int) ([]api.Notification, int64, error) {
	total, err := s.d.Q.CountNotifications(ctx, db.CountNotificationsParams{OrgID: c.OrgID, UserID: c.UserID, UnreadOnly: unreadOnly})
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.d.Q.ListNotifications(ctx, db.ListNotificationsParams{OrgID: c.OrgID, UserID: c.UserID, UnreadOnly: unreadOnly,
		RowLimit: int32(limit), RowOffset: int32((page - 1) * limit)})
	if err != nil {
		return nil, 0, err
	}
	out := make([]api.Notification, len(rows))
	for i, r := range rows {
		out[i] = toNotification(r)
	}
	return out, total, nil
}

// MarkRead menandai satu notifikasi (milik sendiri) dibaca; milik orang lain -> 404.
func (s *Service) MarkRead(ctx context.Context, c pauth.Claims, id uuid.UUID) (api.Notification, error) {
	n, err := s.d.Q.MarkNotificationRead(ctx, db.MarkNotificationReadParams{OrgID: c.OrgID, UserID: c.UserID, ID: id})
	return toNotification(n), err
}

// MarkAllRead menandai semua notifikasi belum dibaca; mengembalikan jumlah yang diubah.
func (s *Service) MarkAllRead(ctx context.Context, c pauth.Claims) (int64, error) {
	return s.d.Q.MarkAllNotificationsRead(ctx, db.MarkAllNotificationsReadParams{OrgID: c.OrgID, UserID: c.UserID})
}

// PublicKey kunci publik VAPID.
func (s *Service) PublicKey() string { return s.push.PublicKey() }

func validEndpoint(e string) bool {
	u, err := url.Parse(e)
	return err == nil && u.Scheme == "https" && u.Host != ""
}

// Subscribe menyimpan (upsert per endpoint) langganan push milik user.
func (s *Service) Subscribe(ctx context.Context, c pauth.Claims, req api.SubscribePushRequest) error {
	if !validEndpoint(req.Endpoint) {
		return httpx.Validation("Endpoint tidak valid", httpx.FieldError{Field: "endpoint", Message: "Harus URL https"})
	}
	ua := ""
	if req.UserAgent != nil {
		ua = *req.UserAgent
		if r := []rune(ua); len(r) > 300 {
			ua = string(r[:300])
		}
	}
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		sub, err := q.UpsertPushSubscription(ctx, db.UpsertPushSubscriptionParams{OrgID: c.OrgID, UserID: c.UserID, Endpoint: req.Endpoint,
			P256dh: req.Keys.P256dh, Auth: req.Keys.Auth, UserAgent: ua})
		if err != nil {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Create, EntityType: "push_subscription", EntityID: sub.ID, Summary: "Mengaktifkan notifikasi push"})
	})
}

// Unsubscribe menghapus (soft) langganan milik user; endpoint tak dikenal diabaikan (idempoten).
func (s *Service) Unsubscribe(ctx context.Context, c pauth.Claims, endpoint string) error {
	return s.d.Tx(ctx, func(tx pgx.Tx, q *db.Queries) error {
		n, err := q.SoftDeletePushSubscriptionByEndpoint(ctx, db.SoftDeletePushSubscriptionByEndpointParams{OrgID: c.OrgID, UserID: c.UserID, Endpoint: endpoint})
		if err != nil || n == 0 {
			return err
		}
		return audit.Record(ctx, tx, audit.Entry{Action: audit.Delete, EntityType: "push_subscription", Summary: "Menonaktifkan notifikasi push"})
	})
}
