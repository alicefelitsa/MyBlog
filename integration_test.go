package main

import (
	"crypto/rand"
	"database/sql"
	"folio/config"
	"folio/models"
	"folio/routers"
	"golang.org/x/crypto/bcrypt"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v1.db")
	db, e := sql.Open("sqlite", path)
	if e != nil {
		t.Fatal(e)
	}
	_, e = db.Exec("create table posts(id integer primary key autoincrement,title text,category text,cover text,body text,date text,published boolean);insert into posts values(10,'old','旧类','flower','content','2025-01-01',0);pragma user_version=1")
	if e != nil {
		t.Fatal(e)
	}
	db.Close()
	db, e = models.Open(path)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	terms, e := models.Terms(db)
	if e != nil || len(terms) != 1 || terms[0].Name != "旧类" {
		t.Fatal(terms, e)
	}
	posts, e := models.List(db, true)
	if e != nil || len(posts) != 1 || posts[0].ID != 10 || posts[0].Published {
		t.Fatal(posts, e)
	}
}

func TestBrowser(t *testing.T) {
	if os.Getenv("BLOG_BROWSER_TEST") != "1" {
		t.Skip("set BLOG_BROWSER_TEST=1 to run with Chrome")
	}
	root, err := os.Getwd()
	if err != nil {
		t.Fatal(err)
	}
	t.Chdir(t.TempDir())
	db, e := models.Open(":memory:")
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	pass := rand.Text()
	hash, _ := bcrypt.GenerateFromPassword([]byte(pass), bcrypt.MinCost)
	r := routers.New(db, config.Config{CredentialsPath: filepath.Join(t.TempDir(), "credentials.json"), Hash: hash, Key: []byte(rand.Text() + rand.Text()), Admin: "admin", Name: "Momo"})
	server := httptest.NewServer(r)
	defer server.Close()
	cmd := exec.Command("node", "web/manage-test.cjs")
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "BLOG_URL="+server.URL, "BLOG_PASS="+pass)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if e = cmd.Run(); e != nil {
		t.Fatal(e)
	}
}
