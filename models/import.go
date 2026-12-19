package models

import (
	"database/sql"
	"strings"
	"time"
)

type MarkdownPost struct {
	Title, Category, Body, Cover string
}

func ImportPosts(db *sql.DB, posts []MarkdownPost, published bool) error {
	if len(posts) == 0 || len(posts) > 100 {
		return Invalid
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	date := time.Now().In(time.FixedZone("CST", 8*3600)).Format("2006-01-02")
	for _, p := range posts {
		title, body, cat := strings.TrimSpace(p.Title), strings.TrimSpace(p.Body), strings.TrimSpace(p.Category)
		if title == "" || body == "" || cat == "" || (p.Cover != "code" && p.Cover != "mountain" && p.Cover != "flower") {
			return Invalid
		}
		var valid, duplicate bool
		err = tx.QueryRow("select exists(select 1 from terms where kind='category' and name=?),exists(select 1 from posts where trim(title)=?)", cat, title).Scan(&valid, &duplicate)
		if err != nil {
			return err
		}
		if !valid {
			return Invalid
		}
		if duplicate {
			return Duplicate
		}
		if _, err = tx.Exec(Insert, title, cat, p.Cover, body, date, published); err != nil {
			return err
		}
	}
	return tx.Commit()
}

type DiscussionBatch struct {
	Existing []struct {
		Title, Category, Body, Note string
		Tags                        []string
	}
	Board []string
}

// AddDiscussion appends tags and owner notes only to unchanged, published posts.
func AddDiscussion(db *sql.DB, batch DiscussionBatch) error {
	if len(batch.Existing) > 100 || len(batch.Board) > 5 || len(batch.Existing)+len(batch.Board) == 0 {
		return Invalid
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	addNote := func(id int, body string) error {
		body = strings.TrimSpace(body)
		if body == "" || len([]rune(body)) > 1000 {
			return Invalid
		}
		_, err := tx.Exec(`insert into comments(post,visitor,name,body,created,status,parent,author)
            select ?,'owner','博主',?,?,'approved',0,1
            where not exists(select 1 from comments where post=? and author=1 and body=?)`, id, body, time.Now().Unix(), id, body)
		return err
	}
	for _, p := range batch.Existing {
		var id, count int
		err = tx.QueryRow("select coalesce(min(id),0),count(*) from posts where title=? and category=? and body=? and published=1", p.Title, p.Category, p.Body).Scan(&id, &count)
		if err != nil {
			return err
		}
		if count != 1 || len(p.Tags) > 5 || (len(p.Tags) == 0 && p.Note == "") {
			return Invalid
		}
		for _, tag := range p.Tags {
			tag = strings.TrimSpace(tag)
			if tag == "" || len([]rune(tag)) > 24 {
				return Invalid
			}
			if _, err = tx.Exec("insert into terms(kind,name) select 'tag',? where not exists(select 1 from terms where kind='tag' and name=? collate nocase)", tag, tag); err != nil {
				return err
			}
			if _, err = tx.Exec("insert or ignore into post_tags(post,tag) select ?,id from terms where kind='tag' and name=? collate nocase order by id limit 1", id, tag); err != nil {
				return err
			}
		}
		if p.Note != "" {
			if err = addNote(id, p.Note); err != nil {
				return err
			}
		}
	}
	if len(batch.Board) > 0 {
		o, err := ReadOptions(tx)
		if err != nil {
			return err
		}
		if !o.Board {
			return Invalid
		}
		for _, body := range batch.Board {
			if err = addNote(-3, body); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}
