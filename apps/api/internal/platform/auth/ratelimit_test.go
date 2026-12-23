package auth

import (
	"testing"
	"time"
)

func TestLimiterAllow(t *testing.T) {
	l := NewLimiter(2, time.Hour)
	now := time.Now()
	l.now = func() time.Time { return now }
	first, second, third := l.Allow("a"), l.Allow("a"), l.Allow("a")
	if !first || !second || third {
		t.Fatal("hanya 2 per jendela")
	}
	if !l.Allow("b") {
		t.Fatal("kunci lain tidak terpengaruh")
	}
	now = now.Add(2 * time.Hour)
	if !l.Allow("c") {
		t.Fatal("jendela baru")
	}
	if len(l.hits) != 1 {
		t.Fatalf("kunci lama harus disapu: %d", len(l.hits))
	}
	if !l.Allow("a") {
		t.Fatal("jendela sudah lewat")
	}
}
