package auth

import (
	"sync"
	"time"
)

// Limiter membatasi percobaan gagal per kunci (mis. IP+email) dalam jendela waktu, in-memory.
type Limiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	now    func() time.Time
	hits   map[string][]time.Time
	swept  time.Time // sapuan kunci kedaluwarsa terakhir (hanya Allow)
}

// NewLimiter membuat limiter: maksimal max kegagalan per window.
func NewLimiter(max int, window time.Duration) *Limiter {
	return &Limiter{max: max, window: window, now: time.Now, hits: map[string][]time.Time{}}
}

func (l *Limiter) prune(key string) []time.Time {
	cut := l.now().Add(-l.window)
	h := l.hits[key]
	i := 0
	for i < len(h) && !h[i].After(cut) {
		i++
	}
	h = h[i:]
	if len(h) == 0 {
		delete(l.hits, key)
	} else {
		l.hits[key] = h
	}
	return h
}

// Blocked true bila kunci sudah mencapai batas kegagalan di jendela berjalan.
func (l *Limiter) Blocked(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.prune(key)) >= l.max
}

// Fail mencatat satu kegagalan.
func (l *Limiter) Fail(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.prune(key)
	l.hits[key] = append(l.hits[key], l.now())
}

// Allow mencatat satu percobaan dan melaporkan apakah masih di dalam batas, secara atomik
// (dipakai bila setiap percobaan dihitung, bukan hanya kegagalan). Percobaan yang ditolak tidak dicatat.
func (l *Limiter) Allow(key string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	// Kunci yang tidak pernah dipakai lagi harus tetap terbuang: endpoint publik bisa dipanggil dari banyak IP.
	if now := l.now(); now.Sub(l.swept) >= l.window {
		for k := range l.hits {
			l.prune(k)
		}
		l.swept = now
	}
	if len(l.prune(key)) >= l.max {
		return false
	}
	l.hits[key] = append(l.hits[key], l.now())
	return true
}

// Reset menghapus catatan kunci (setelah login sukses).
func (l *Limiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.hits, key)
}
