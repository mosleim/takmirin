package auth

import "context"

type ctxKey struct{}

// WithClaims menaruh claims di context.
func WithClaims(ctx context.Context, c Claims) context.Context {
	return context.WithValue(ctx, ctxKey{}, c)
}

// FromContext mengambil claims; ok=false bila request tidak terautentikasi.
func FromContext(ctx context.Context) (Claims, bool) {
	c, ok := ctx.Value(ctxKey{}).(Claims)
	return c, ok
}

// WithoutClaims membuang claims dari context (request diperlakukan tidak terautentikasi).
func WithoutClaims(ctx context.Context) context.Context {
	return context.WithValue(ctx, ctxKey{}, nil)
}
