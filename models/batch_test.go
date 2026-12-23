package models

import (
	"database/sql"
	"testing"
)

func TestSetPublication(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	before, err := List(db, false)
	if err != nil || len(before) < 2 {
		t.Fatal(err)
	}
	ids := []int{before[0].ID, before[1].ID}
	if err := SetPublication(db, []int{ids[0], 99999}, false); err != sql.ErrNoRows {
		t.Fatal(err)
	}
	check := func(want int) {
		t.Helper()
		posts, err := List(db, false)
		if err != nil || len(posts) != want {
			t.Fatalf("public posts %d, want %d: %v", len(posts), want, err)
		}
	}
	check(len(before))
	if err := SetPublication(db, ids, false); err != nil {
		t.Fatal(err)
	}
	check(len(before) - 2)
	if err := SetPublication(db, ids, true); err != nil {
		t.Fatal(err)
	}
	check(len(before))
}

func TestPublicationTags(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	posts, err := List(db, false)
	if err != nil || len(posts) < 2 {
		t.Fatal(err)
	}
	p := posts[0]
	for _, tags := range [][]string{nil, {"Go"}, {"Go", "Go"}, {"Go", "摄影", "美食", "插画"}} {
		p.Tags = tags
		if err := Save(db, p, ""); err != Invalid {
			t.Fatalf("published with tags %v: %v", tags, err)
		}
	}
	p.Published = false
	p.Tags = nil
	if err := Save(db, p, ""); err != nil {
		t.Fatal(err)
	}
	var draft int
	if err := db.QueryRow("select max(id) from posts").Scan(&draft); err != nil {
		t.Fatal(err)
	}
	if err := SetPublication(db, []int{p.ID}, false); err != nil {
		t.Fatal(err)
	}
	if err := SetPublication(db, []int{p.ID, draft}, true); err != Invalid {
		t.Fatal(err)
	}
	if visible, err := List(db, false); err != nil || len(visible) != len(posts)-1 {
		t.Fatalf("partial publication: %d posts, %v", len(visible), err)
	}
}

func TestBatchDelete(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	_, err = db.Exec(`
		insert into terms(id,kind,name) values(200,'category','unused'),(201,'category','used');
		insert into posts(category) values('used');
		insert into comments(id,post,parent) values(200,-3,0),(201,-3,200),(202,-3,201),(203,1,0);
	`)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		list string
		ids  []string
		want error
	}{
		{"category", []string{"200", "201"}, Used},
		{"category", []string{"200"}, nil},
		{"guestbook", []string{"200", "203"}, Invalid},
		{"guestbook", []string{"200", "201"}, nil},
	} {
		if err := BatchDelete(db, c.list, c.ids); err != c.want {
			t.Fatalf("%s %v: %v", c.list, c.ids, err)
		}
	}
	var remaining int
	if err := db.QueryRow("select id from comments where id>=200 order by id").Scan(&remaining); err != nil || remaining != 203 {
		t.Fatalf("remaining comment %d: %v", remaining, err)
	}
}
