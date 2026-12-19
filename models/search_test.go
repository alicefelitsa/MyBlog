package models

import (
	"context"
	"testing"
)

func TestSearch(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec("insert into terms(kind,name) values('category','needle category'),('tag','needle tag')"); err != nil {
		t.Fatal(err)
	}
	add := func(title, category, body string, published bool) int {
		r, err := db.Exec(Insert, title, category, "", body, "2026-01-01", published)
		if err != nil {
			t.Fatal(err)
		}
		id, _ := r.LastInsertId()
		return int(id)
	}
	title := add("NEEDLE", "普通", "", true)
	tag := add("tag", "普通", "", true)
	if _, err = db.Exec("insert into post_tags select ?,id from terms where kind='tag' and name='needle tag'", tag); err != nil {
		t.Fatal(err)
	}
	cat := add("category", "needle category", "", true)
	for range 10 {
		add("body", "普通", "a needle b", true)
	}
	add("needle draft", "普通", "", false)
	search := func(q string, category, page int, quick bool) SearchResult {
		v, e := Search(context.Background(), db, q, category, page, quick)
		if e != nil {
			t.Fatal(e)
		}
		return v
	}
	v := search("needle", 0, 1, true)
	if v.Total != 13 || len(v.Items) != 5 || v.Items[0].ID != title || v.Items[1].ID != tag || v.Items[2].ID != cat {
		t.Fatal(v)
	}
	if v = search("needle", 0, 99, false); v.Page != 2 || len(v.Items) != 3 {
		t.Fatal(v)
	}
	if v = search("needle", v.Categories[0].ID, 1, false); v.Total != 1 || v.Items[0].ID != cat {
		t.Fatal(v)
	}
	if v = search("never%_match", 0, 1, false); v.Total != 0 || len(v.Items) != 3 {
		t.Fatal(v)
	}
}
