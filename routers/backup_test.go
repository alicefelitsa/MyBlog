package routers

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"folio/config"
	"folio/models"
	"github.com/golang-jwt/jwt/v5"
)

func TestBackupAndRestore(t *testing.T) {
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
	post := func(endpoint string, data []byte, status int) []byte {
		t.Helper()
		req := httptest.NewRequest("POST", "/api/admin/restore"+endpoint, bytes.NewReader(data))
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != status {
			t.Fatalf("got %d: %s", rec.Code, rec.Body.String())
		}
		return rec.Body.Bytes()
	}
	post("", []byte("not a backup"), 400)
	for _, extra := range []string{"", "../outside", "credentials.json", path} {
		var incomplete bytes.Buffer
		zw := zip.NewWriter(&incomplete)
		dest, _ := zw.Create("blog.db")
		dest.Write(read("blog.db"))
		if extra != "" {
			dest, _ = zw.Create(extra)
			dest.Write([]byte("wrong image"))
		}
		if err := zw.Close(); err != nil {
			t.Fatal(err)
		}
		post("", incomplete.Bytes(), 400)
	}
	preview := func() string {
		t.Helper()
		var result struct {
			ID      string
			Preview models.RestorePreview
		}
		if err := json.Unmarshal(post("", w.Body.Bytes(), 200), &result); err != nil || result.ID == "" || result.Preview.Images != 1 {
			t.Fatal(result, err)
		}
		return result.ID
	}
	confirm := func(id string, ok bool, status int) string {
		data, _ := json.Marshal(map[string]any{"id": id, "confirm": ok})
		return string(post("/confirm", data, status))
	}
	id := preview()
	confirm(id, false, 200)
	confirm(id, true, 409)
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

	if _, err = db.Exec("update posts set title='changed'"); err != nil {
		t.Fatal(err)
	}
	extra, err := models.SaveMedia(db, []byte("GIF89aextra"))
	if err != nil {
		t.Fatal(err)
	}
	extraPath, err := models.MediaPath(db, extra)
	if err != nil {
		t.Fatal(err)
	}
	// Simulate failure installing the staged directory after the transaction starts.
	id = preview()
	dirs, err := filepath.Glob("backups/.restore-*/uploads/images")
	if err != nil || len(dirs) != 1 {
		t.Fatal(dirs, err)
	}
	if err = os.Rename(dirs[0], dirs[0]+"-unavailable"); err != nil {
		t.Fatal(err)
	}
	confirm(id, true, 500)
	if _, err = os.Stat(extraPath); err != nil {
		t.Fatal("lost original image", err)
	}
	if got, err := models.MediaPath(db, extra); err != nil || got != extraPath {
		t.Fatal("lost original row", err)
	}
	id = preview()
	var safety struct{ Safety string }
	if err = json.Unmarshal([]byte(confirm(id, true, 200)), &safety); err != nil || safety.Safety == "" {
		t.Fatal(safety, err)
	}
	confirm(id, true, 409)
	if _, err = os.Stat(filepath.Join(safety.Safety, extraPath)); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(extraPath); !os.IsNotExist(err) {
		t.Fatal(err)
	}
	old, err := models.Open(filepath.Join(safety.Safety, "blog.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer old.Close()
	var title string
	if err = old.QueryRow("select title from posts limit 1").Scan(&title); err != nil || title != "changed" {
		t.Fatal(title, err)
	}
	if err = db.QueryRow("select title from posts limit 1").Scan(&title); err != nil || title == "changed" {
		t.Fatal(title, err)
	}
	img := httptest.NewRecorder()
	r.ServeHTTP(img, httptest.NewRequest("GET", url, nil))
	if img.Code != 200 || !bytes.Equal(img.Body.Bytes(), data) {
		t.Fatal("old image not restored")
	}
	if download().Code != 200 {
		t.Fatal("backup failed after restore")
	}
}
