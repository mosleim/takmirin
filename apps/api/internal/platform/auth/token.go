package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

// Umur token (00-OVERVIEW §2).
const (
	AccessTTL  = 15 * time.Minute
	RefreshTTL = 30 * 24 * time.Hour
)

// Claims adalah identitas yang dibawa request terautentikasi.
type Claims struct {
	UserID uuid.UUID
	OrgID  uuid.UUID
	Role   string
}

type jwtClaims struct {
	Org  string `json:"org"`
	Role string `json:"role"`
	jwt.RegisteredClaims
}

// Manager menerbitkan/memverifikasi JWT dan mengatur cookie sesuai konfigurasi.
type Manager struct {
	secret []byte
	secure bool
	now    func() time.Time
}

// NewManager membuat Manager. secret kosong hanya untuk dev (dipakai nilai tetap tidak aman).
func NewManager(secret string, cookieSecure bool) *Manager {
	if secret == "" {
		secret = "dev-insecure-secret-do-not-use-in-prod"
	}
	return &Manager{secret: []byte(secret), secure: cookieSecure, now: time.Now}
}

// IssueAccess membuat JWT HS256 (sub, org, role, iat, exp, jti).
func (m *Manager) IssueAccess(c Claims) (token string, exp time.Time, err error) {
	now := m.now()
	exp = now.Add(AccessTTL)
	t := jwt.NewWithClaims(jwt.SigningMethodHS256, jwtClaims{
		Org: c.OrgID.String(), Role: c.Role,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject: c.UserID.String(), IssuedAt: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(exp), ID: uuid.NewString(),
		},
	})
	token, err = t.SignedString(m.secret)
	return token, exp, err
}

// ParseAccess memverifikasi tanda tangan (HS256 saja) dan kedaluwarsa.
func (m *Manager) ParseAccess(token string) (Claims, error) {
	var jc jwtClaims
	_, err := jwt.ParseWithClaims(token, &jc, func(*jwt.Token) (any, error) { return m.secret, nil },
		jwt.WithValidMethods([]string{"HS256"}), jwt.WithTimeFunc(m.now), jwt.WithExpirationRequired())
	if err != nil {
		return Claims{}, err
	}
	uid, err1 := uuid.Parse(jc.Subject)
	oid, err2 := uuid.Parse(jc.Org)
	if err1 != nil || err2 != nil || jc.Role == "" {
		return Claims{}, errors.New("auth: klaim tidak lengkap")
	}
	return Claims{UserID: uid, OrgID: oid, Role: jc.Role}, nil
}

// NewRefreshToken membuat token opaque 32 byte (base64url) dan hash SHA-256-nya (hex) untuk disimpan.
func NewRefreshToken() (raw, hash string, err error) {
	b := make([]byte, 32)
	if _, err = rand.Read(b); err != nil {
		return "", "", fmt.Errorf("auth: acak: %w", err)
	}
	raw = base64.RawURLEncoding.EncodeToString(b)
	return raw, HashToken(raw), nil
}

// NewCSRFToken membuat token CSRF acak.
func NewCSRFToken() (string, error) {
	b := make([]byte, 24)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// HashToken menghitung SHA-256 (hex) dari token refresh mentah.
func HashToken(raw string) string {
	s := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(s[:])
}
