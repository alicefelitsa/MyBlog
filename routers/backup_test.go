package routers

import (
	"archive/zip"
	"bytes"
	"io"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"folio/config"
	"folio/models"
	"github.com/golang-jwt/jwt/v5"
)

func TestBackupDownload(t *testing.T) {
	t.Chdir(t.TempDir())
	db, err := models.Open("site.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec("pragma journal_mode=wal"); err != nil {
		t.Fatal(err)
	}
	data := []byte("GIF89asample")
	url, err := models.SaveMedia(db, data)
	if err != nil {
		t.Fatal(err)
	}
	path, err := models.MediaPath(db, url)
	if err != nil {
		t.Fatal(err)
	}
	cfg := config.Config{Admin: "admin", Key: bytes.Repeat([]byte{1}, 32)}
	r := New(db, cfg)
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{Subject: cfg.Admin, ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Minute))}).SignedString(cfg.Key)
	if err != nil {
		t.Fatal(err)
	}
	download := func() *httptest.ResponseRecorder {
		req := httptest.NewRequest("GET", "/api/admin/backup", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	w := download()
	if w.Code != 200 || !strings.Contains(w.Header().Get("Content-Disposition"), "blog-backup-") || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal(w.Code, w.Header())
	}
	z, err := zip.NewReader(bytes.NewReader(w.Body.Bytes()), int64(w.Body.Len()))
	if err != nil {
		t.Fatal(err)
	}
	if len(z.File) != 3 {
		t.Fatal("unexpected archive contents", z.File)
	}
	read := func(name string) []byte {
		t.Helper()
		f, err := z.Open(name)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		b, err := io.ReadAll(f)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	if !bytes.Equal(read(path), data) {
		t.Fatal("image mismatch")
	}
	if err = os.WriteFile("restored.db", read("blog.db"), 0600); err != nil {
		t.Fatal(err)
	}
	restored, err := models.Open("restored.db")
	if err != nil {
		t.Fatal(err)
	}
	defer restored.Close()
	if got, err := models.MediaPath(restored, url); err != nil || got != path {
		t.Fatal(got, err)
	}
	if err = os.WriteFile(path, []byte("broken"), 0600); err != nil {
		t.Fatal(err)
	}
	if download().Code != 500 {
		t.Fatal("corrupt image accepted")
	}
	if err = os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if download().Code != 500 {
		t.Fatal("missing image accepted")
	}
}
