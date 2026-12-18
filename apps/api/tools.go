//go:build tools

// Menjaga dependensi yang disetujui (00-OVERVIEW / tugas 01) tetap di go.mod sampai dipakai tugas lain.
package tools

import (
	_ "github.com/SherClockHolmes/webpush-go"
	_ "github.com/chromedp/chromedp"
	_ "github.com/disintegration/imaging"
	_ "github.com/golang-jwt/jwt/v5"
	_ "github.com/google/uuid"
	_ "github.com/microcosm-cc/bluemonday"
	_ "github.com/pdfcpu/pdfcpu/pkg/api"
	_ "github.com/skip2/go-qrcode"
	_ "github.com/stretchr/testify/require"
	_ "golang.org/x/crypto/argon2"
)
