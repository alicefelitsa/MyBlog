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
