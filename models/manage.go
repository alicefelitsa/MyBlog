package models

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"
)

var Invalid = errors.New("invalid")
var Used = errors.New("used")
var Duplicate = errors.New("duplicate")

type Term struct {
	ID         int
	Kind, Name string
}

func Terms(db *sql.DB) ([]Term, error) {
	rows, e := db.Query("select id,kind,name from terms order by id")
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Term{}
	for rows.Next() {
		var t Term
		if e = rows.Scan(&t.ID, &t.Kind, &t.Name); e != nil {
			return nil, e
		}
		out = append(out, t)
	}
	return out, rows.Err()
}
func ChangeTerm(db *sql.DB, t Term, remove bool) error {
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if e = changeTerm(tx, t, remove); e != nil {
		return e
	}
	return tx.Commit()
}
func changeTerm(tx *sql.Tx, t Term, remove bool) error {
	var e error
	var old string
	if t.ID != 0 {
		if e = tx.QueryRow("select name,kind from terms where id=?", t.ID).Scan(&old, &t.Kind); e != nil {
			return e
		}
	}
	if remove {
		var used bool
		if e = tx.QueryRow("select exists(select 1 from posts where category=? and ?='category') or exists(select 1 from post_tags where tag=?)", old, t.Kind, t.ID).Scan(&used); e != nil {
			return e
		}
		if used {
			return Used
		}
		_, e = tx.Exec("delete from terms where id=?", t.ID)
	} else {
		if t.Kind != "category" && t.Kind != "tag" || t.Name == "" || t.Kind == "category" && t.Name == "全部" {
			return Invalid
		}
		var exists bool
		if e = tx.QueryRow("select exists(select 1 from terms where kind=? and name=? and id<>?)", t.Kind, t.Name, t.ID).Scan(&exists); e != nil {
			return e
		}
		if exists {
			return Duplicate
		}
		if t.ID == 0 {
			_, e = tx.Exec("insert into terms(kind,name) values(?,?)", t.Kind, t.Name)
		} else {
			_, e = tx.Exec("update terms set name=? where id=?", t.Name, t.ID)
			if e == nil && t.Kind == "category" {
				_, e = tx.Exec("update posts set category=? where category=?", t.Name, old)
			}
		}
	}
	return e
}
func validImage(tx *sql.Tx, url string) bool {
	var found bool
	return tx.QueryRow("select exists(select 1 from media where url=?)", url).Scan(&found) == nil && found
}
func Save(db *sql.DB, p Post, id string) error {
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if p.Cover != "mountain" && p.Cover != "flower" && p.Cover != "code" && !validImage(tx, p.Cover) {
		return Invalid
	}
	var exists bool
	if e = tx.QueryRow("select exists(select 1 from terms where kind='category' and name=?)", p.Category).Scan(&exists); e != nil {
		return e
	}
	if !exists {
		return Invalid
	}
	args := []any{p.Title, p.Category, p.Cover, p.Body, p.Date, p.Published}
	var key int64
	if id == "" {
		r, err := tx.Exec(Insert, args...)
		if err != nil {
			return err
		}
		key, e = r.LastInsertId()
	} else {
		if e = tx.QueryRow("select id from posts where id=?", id).Scan(&key); e != nil {
			return e
		}
		_, e = tx.Exec("update posts set title=?,category=?,cover=?,body=?,date=?,published=? where id=?", append(args, key)...)
	}
	if e != nil {
		return e
	}
	if _, e = tx.Exec("delete from post_tags where post=?", key); e != nil {
		return e
	}
	for _, name := range p.Tags {
		var tag int
		if tx.QueryRow("select id from terms where kind='tag' and name=?", name).Scan(&tag) != nil {
			return Invalid
		}
		if _, e = tx.Exec("insert or ignore into post_tags values(?,?)", key, tag); e != nil {
			return e
		}
	}
	return tx.Commit()
}
func SaveSite(db *sql.DB, data map[string]string) error {
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if data["avatar"] != "" && !validImage(tx, data["avatar"]) {
		return Invalid
	}
	b, e := json.Marshal(data)
	if e != nil {
		return e
	}
	if _, e = tx.Exec("insert or replace into settings values(1,?)", string(b)); e != nil {
		return e
	}
	return tx.Commit()
}
func RemoveMedia(db *sql.DB, url string) error {
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	if e = removeMedia(tx, url); e != nil {
		return e
	}
	return tx.Commit()
}
func removeMedia(tx *sql.Tx, url string) error {
	var e error
	var used bool
	if e = tx.QueryRow("select exists(select 1 from posts where cover=? or instr(body,?)>0) or exists(select 1 from settings where json_extract(data,'$.avatar')=?)", url, url, url).Scan(&used); e != nil {
		return e
	}
	if used {
		return Used
	}
	return deleteRow(tx, "delete from media where url=?", url)
}

func deleteRow(tx *sql.Tx, query string, key any) error {
	res, err := tx.Exec(query, key)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err == nil && n == 0 {
		return sql.ErrNoRows
	}
	return err
}

func BatchDelete(db *sql.DB, list string, ids []string) error {
	if len(ids) == 0 || len(ids) > 100 {
		return Invalid
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, key := range ids {
		if list == "media" {
			if err := removeMedia(tx, key); err != nil {
				return err
			}
			continue
		}
		id, err := strconv.Atoi(key)
		if err != nil || id <= 0 {
			return Invalid
		}
		switch list {
		case "posts":
			err = deleteRow(tx, "delete from posts where id=?", id)
		case "links":
			err = deleteRow(tx, "delete from friends where id=?", id)
		case "category", "tag":
			var kind string
			if err = tx.QueryRow("select kind from terms where id=?", id).Scan(&kind); err != nil {
				return err
			}
			if kind != list {
				return Invalid
			}
			err = changeTerm(tx, Term{ID: id}, true)
		case "comments", "guestbook":
			// Validate all roots before deleting overlapping reply threads together.
			var post int
			if err = tx.QueryRow("select post from comments where id=?", id).Scan(&post); err != nil {
				return err
			}
			if list == "guestbook" && post != -3 {
				return Invalid
			}
		default:
			return Invalid
		}
		if err != nil {
			return err
		}
	}
	if list == "comments" || list == "guestbook" {
		keys, _ := json.Marshal(ids)
		_, err = tx.Exec(`with recursive thread(id) as (
			select cast(value as integer) from json_each(?)
			union select c.id from comments c join thread t on c.parent=t.id
		) delete from comments where id in (select id from thread)`, string(keys))
		if err != nil {
			return err
		}
	}
	return tx.Commit()
}
