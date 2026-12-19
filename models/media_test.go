package models

import (
	"bytes"
	"database/sql"
	"os"
	"testing"
)

func TestMediaMigration(t *testing.T) {
	t.Chdir(t.TempDir())
	data := []byte("\x89PNG\r\n\x1a\nsample")
	url, path, _ := imagePaths(data)
	db, err := sql.Open("sqlite", "old.db")
	if err != nil {
		t.Fatal(err)
	}
	_, err = db.Exec("create table media(url text primary key,mime text,bytes blob); pragma user_version=4; insert into media values(?,'image/png',?)", url, data)
	db.Close()
	if err != nil {
		t.Fatal(err)
	}
	// Fail before committing, then retry with the original blob intact.
	if err = os.WriteFile("uploads", nil, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err = Open("old.db"); err == nil {
		t.Fatal("expected blocked migration")
	}
	if err = os.Remove("uploads"); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		db, err = Open("old.db")
		if err != nil {
			t.Fatal(err)
		}
		got, err := MediaPath(db, url)
		if err != nil || got != path {
			t.Fatal(got, err)
		}
		if b, err := os.ReadFile(path); err != nil || !bytes.Equal(b, data) {
			t.Fatal("file mismatch", err)
		}
		var cols string
		if err = db.QueryRow("select group_concat(name) from pragma_table_info('media')").Scan(&cols); err != nil || cols != "url,path" {
			t.Fatal(cols, err)
		}
		db.Close()
	}
}

func TestMediaBatchDelete(t *testing.T) {
	t.Chdir(t.TempDir())
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	save := func(s string) string {
		t.Helper()
		url, err := SaveMedia(db, []byte("GIF89a"+s))
		if err != nil {
			t.Fatal(err)
		}
		return url
	}
	first, second := save("1"), save("2")
	if save("1") != first {
		t.Fatal("duplicate URL changed")
	}
	path, err := MediaPath(db, first)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec("insert into posts(cover) values(?)", second); err != nil {
		t.Fatal(err)
	}
	if err = BatchDelete(db, "media", []string{first, second}); err != Used {
		t.Fatal(err)
	}
	if _, err = os.Stat(path); err != nil {
		t.Fatal(err)
	}
	if err = BatchDelete(db, "media", []string{first}); err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(path); !os.IsNotExist(err) {
		t.Fatal("file not removed", err)
	}
}
