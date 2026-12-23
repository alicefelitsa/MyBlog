package models

import (
	"os"
	"slices"
	"testing"
)

func TestCoverUpgrade(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.Mkdir("backups", 0700); err != nil {
		t.Fatal(err)
	}
	db, err := Open("site.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(`delete from posts;
	with recursive n(i) as (values(1) union all select i+1 from n where i<400)
	insert into posts(id,title,category,body,cover,published)
	select i,'Post '||i,'技术','Body',case i%3 when 0 then 'flower' when 1 then 'code' else 'mountain' end,1 from n;
	insert into posts(id,cover,published) values(401,'/api/images/custom.png',1),(402,'flower',0),(403,'orbit',1);
	pragma user_version=5;`)
	if err != nil {
		t.Fatal(err)
	}
	file, err := os.Create("old.zip")
	if err != nil {
		t.Fatal(err)
	}
	err = WriteBackup(t.Context(), db, t.TempDir(), file)
	file.Close()
	if err != nil {
		t.Fatal(err)
	}
	read := func() []string {
		t.Helper()
		rows, err := db.Query("select cover from posts order by id")
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var names []string
		for rows.Next() {
			var name string
			if err := rows.Scan(&name); err != nil {
				t.Fatal(err)
			}
			names = append(names, name)
		}
		if rows.Err() != nil || len(names) != 403 {
			t.Fatal(len(names), rows.Err())
		}
		return names
	}
	before := read()
	if err := initialize(db); err != nil {
		t.Fatal(err)
	}
	got := read()
	if !slices.Equal(before[400:], got[400:]) {
		t.Fatal("changed a custom cover, draft or existing illustration")
	}
	counts := map[string]int{}
	for i, name := range got[:400] {
		if !slices.Contains(illustrations, name) || (i > 0 && got[i-1] == name) {
			t.Fatal(i, name)
		}
		counts[name]++
	}
	for _, name := range illustrations {
		if counts[name] != 50 || !presetCover(name) {
			t.Fatal(name, counts)
		}
	}
	if err := initialize(db); err != nil || !slices.Equal(got, read()) {
		t.Fatal("repeated upgrade", err)
	}
	dir := t.TempDir()
	if _, err := CheckRestore(t.Context(), db, "old.zip", dir); err != nil {
		t.Fatal(err)
	}
	if _, err := Restore(db, dir); err != nil || !slices.Equal(before, read()) {
		t.Fatal("restore old covers", err)
	}
}
