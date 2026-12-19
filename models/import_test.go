package models

import "testing"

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
