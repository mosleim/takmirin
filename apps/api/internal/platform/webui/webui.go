// Package webui menyajikan build web (SPA/PWA) dari direktori statis dengan fallback ke index.html,
// header cache yang benar untuk PWA, tanpa listing direktori.
package webui

import (
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path"
	"strings"
	"time"

	"github.com/go-chi/chi/v5/middleware"
)

func init() { _ = mime.AddExtensionType(".webmanifest", "application/manifest+json") }

// Mux mengarahkan /api dan /api/* ke api, sisanya ke aset web dari dir.
func Mux(api http.Handler, dir string) http.Handler {
	static := middleware.Compress(5)(Handler(dir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			api.ServeHTTP(w, r)
			return
		}
		static.ServeHTTP(w, r)
	})
}

// Handler menyajikan berkas dari dir. Path tak ditemukan tanpa ekstensi (rute SPA) -> index.html;
// path tak ditemukan berekstensi (mis. /assets/x.js) -> 404 agar tidak menyajikan HTML sebagai JS.
func Handler(dir string) http.Handler {
	root := os.DirFS(dir)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if name == "" {
			name = "index.html"
		}
		f, info := open(root, name)
		if f == nil {
			if path.Ext(name) != "" {
				http.NotFound(w, r)
				return
			}
			name = "index.html"
			if f, info = open(root, name); f == nil {
				http.NotFound(w, r)
				return
			}
		}
		defer f.Close()
		rs, ok := f.(io.ReadSeeker)
		if !ok {
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		if strings.HasPrefix(name, "assets/") {
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			h.Set("Cache-Control", "no-cache") // index.html, sw.js, manifest, offline.html, ikon: selalu revalidasi
		}
		if ct := mime.TypeByExtension(path.Ext(name)); ct != "" {
			h.Set("Content-Type", ct)
		}
		http.ServeContent(w, r, name, info.ModTime().Truncate(time.Second), rs)
	})
}

// open membuka berkas biasa (bukan direktori); nil bila tak ada.
func open(root fs.FS, name string) (fs.File, fs.FileInfo) {
	f, err := root.Open(name)
	if err != nil {
		return nil, nil
	}
	info, err := f.Stat()
	if err != nil || info.IsDir() {
		_ = f.Close()
		return nil, nil
	}
	return f, info
}
