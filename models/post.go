package models

import (
	"database/sql"
	"embed"
	"encoding/json"
	_ "modernc.org/sqlite"
)

type Post struct {
	Views, Likes, Comments             int
	ID                                 int
	Title, Category, Cover, Body, Date string
	Published                          bool
	Tags                               []string
	CategoryID                         int
	TagIDs                             []int
}

//go:embed seed.json
var files embed.FS

func Open(path string) (*sql.DB, error) {
	db, e := sql.Open("sqlite", path)
	if e != nil {
		return nil, e
	}
	db.SetMaxOpenConns(1)
	if e = initialize(db); e != nil {
		db.Close()
		return nil, e
	}
	return db, nil
}

func initialize(db *sql.DB) error {
	tx, e := db.Begin()
	if e != nil {
		return e
	}
	defer tx.Rollback()
	var version int
	if e = tx.QueryRow("pragma user_version").Scan(&version); e != nil {
		return e
	}
	if version == 0 {
		_, e = tx.Exec("create table posts(id integer primary key autoincrement,title text,category text,cover text,body text,date text,published boolean); pragma user_version=1")
		if e != nil {
			return e
		}
	}
	if version < 2 {
		_, e = tx.Exec(`create table terms(id integer primary key autoincrement,kind text not null,name text not null,unique(kind,name));
 insert into terms(kind,name) select distinct 'category',category from posts;
 create table post_tags(post integer,tag integer,primary key(post,tag));
 create trigger cleanup after delete on posts begin delete from post_tags where post=old.id; end;
 create table settings(id integer primary key,data text);
 create table media(url text primary key,mime text,bytes blob);
 pragma user_version=2;`)
		if e != nil {
			return e
		}
	}
	if version == 0 {
		var seed []Post
		b, _ := files.ReadFile("seed.json")
		if e = json.Unmarshal(b, &seed); e != nil {
			return e
		}
		for _, p := range seed {
			if _, e = tx.Exec("insert or ignore into terms(kind,name) values('category',?)", p.Category); e != nil {
				return e
			}
			for _, tag := range p.Tags {
				if _, e = tx.Exec("insert or ignore into terms(kind,name) values('tag',?)", tag); e != nil {
					return e
				}
			}
			p.Published = true
			if e = savePost(tx, p, ""); e != nil {
				return e
			}
		}
	}
	if version < 3 {
		if _, e = tx.Exec(communitySchema); e != nil {
			return e
		}
	}
	if version < 4 {
		if _, e = tx.Exec(socialSchema); e != nil {
			return e
		}
	}
	if version < 5 {
		if e = migrateMedia(tx); e != nil {
			return e
		}
	}
	if version == 5 {
		if e = redistributeCovers(tx); e != nil {
			return e
		}
	}
	if version < 6 {
		if _, e = tx.Exec("pragma user_version=6"); e != nil {
			return e
		}
	}
	return tx.Commit()
}

const Insert = "insert into posts(title,category,cover,body,date,published) values(?,?,?,?,?,?)"

func SetPublication(db *sql.DB, ids []int, published bool) error {
	if len(ids) == 0 || len(ids) > 100 {
		return Invalid
	}
	seen := make(map[int]bool, len(ids))
	for _, id := range ids {
		if id <= 0 || seen[id] {
			return Invalid
		}
		seen[id] = true
	}
	keys, err := json.Marshal(ids)
	if err != nil {
		return err
	}
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if published {
		var invalid bool
		err = tx.QueryRow(`select exists(select 1 from posts where id in (select value from json_each(?))
			and (select count(*) from post_tags where post=posts.id) not between 2 and 3)`, string(keys)).Scan(&invalid)
		if err != nil {
			return err
		}
		if invalid {
			return Invalid
		}
	}
	result, err := tx.Exec("update posts set published=? where id in (select value from json_each(?))", published, string(keys))
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != int64(len(ids)) {
		return sql.ErrNoRows
	}
	return tx.Commit()
}

func List(db *sql.DB, admin bool) ([]Post, error) {
	rows, e := db.Query("select posts.*,coalesce((select id from terms where kind='category' and name=posts.category),0),(select json_group_array(json_object('ID',terms.id,'Name',terms.name)) from post_tags join terms on terms.id=tag where post=posts.id),(select coalesce(sum(hits),0) from traffic where page=posts.id),(select count(*) from likes where post=posts.id),(select count(*) from public_comments where post=posts.id) from posts where published=1 or ? order by date desc,id desc", admin)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	out := []Post{}
	for rows.Next() {
		var p Post
		var tags string
		if e = rows.Scan(&p.ID, &p.Title, &p.Category, &p.Cover, &p.Body, &p.Date, &p.Published, &p.CategoryID, &tags, &p.Views, &p.Likes, &p.Comments); e != nil {
			return nil, e
		}
		var labels []Term
		if e = json.Unmarshal([]byte(tags), &labels); e != nil {
			return nil, e
		}
		p.Tags = make([]string, len(labels))
		p.TagIDs = make([]int, len(labels))
		for i, t := range labels {
			p.Tags[i], p.TagIDs[i] = t.Name, t.ID
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
