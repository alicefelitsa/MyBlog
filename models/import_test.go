package models

import (
	"encoding/json"
	"testing"
)

func TestMarkdownImport(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	before, err := List(db, true)
	if err != nil || len(before) == 0 {
		t.Fatal(err)
	}
	p := MarkdownPost{"导入测试", before[0].Category, "## 内容", "flower"}
	q := p
	q.Title = "另一篇"
	q.Category = "不存在的分类"
	if ImportPosts(db, []MarkdownPost{p, q}, true) != Invalid {
		t.Fatal("category")
	}
	if ImportPosts(db, []MarkdownPost{p, p}, true) != Duplicate {
		t.Fatal("duplicate")
	}
	if err = ImportPosts(db, []MarkdownPost{p}, false); err != nil {
		t.Fatal(err)
	}
	if ImportPosts(db, []MarkdownPost{p}, true) != Duplicate {
		t.Fatal("existing")
	}
	pub, err := List(db, false)
	if err != nil || len(pub) != len(before) {
		t.Fatal("draft leaked or partial import")
	}
	q.Category = p.Category
	if err = ImportPosts(db, []MarkdownPost{q}, true); err != nil {
		t.Fatal(err)
	}
	all, err := List(db, true)
	if err != nil || len(all) != len(before)+2 {
		t.Fatal("wrong count")
	}
}

func TestDiscussionBatch(t *testing.T) {
	db, err := Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	posts, err := List(db, false)
	if err != nil || len(posts) == 0 {
		t.Fatal(err)
	}
	p := posts[0]
	var b DiscussionBatch
	if err = json.Unmarshal([]byte(`{"Existing":[{"Tags":["样例","样例"],"Note":"讨论问题"}],"Board":["话题",""]}`), &b); err != nil {
		t.Fatal(err)
	}
	a := &b.Existing[0]
	a.Title, a.Category, a.Body = p.Title, p.Category, p.Body
	if AddDiscussion(db, b) != Invalid {
		t.Fatal("empty board note")
	}
	var n int
	if err = db.QueryRow("select count(*) from terms where name='样例'").Scan(&n); err != nil || n != 0 {
		t.Fatal("partial write", err)
	}
	b.Board = b.Board[:1]
	for i := 0; i < 2; i++ {
		if err = AddDiscussion(db, b); err != nil {
			t.Fatal(err)
		}
	}
	if err = db.QueryRow("select count(*) from public_comments where author=1 and body in ('话题','讨论问题')").Scan(&n); err != nil || n != 2 {
		t.Fatal(n, err)
	}
	if err = db.QueryRow("select count(*) from post_tags join terms on terms.id=tag where post=? and name='样例'", p.ID).Scan(&n); err != nil || n != 1 {
		t.Fatal(n, err)
	}
	a.Body += "变更"
	if AddDiscussion(db, b) != Invalid {
		t.Fatal("changed post")
	}
}
