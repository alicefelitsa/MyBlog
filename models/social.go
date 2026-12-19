package models

import (
	"database/sql"
	"errors"
	"time"
)

const socialSchema = `
alter table comments add column parent integer not null default 0;
alter table comments add column author integer not null default 0;
create index comments_parent on comments(parent);
create view public_comments as
 with recursive visible(id) as (
 select id from comments where parent=0 and status='approved'
 union all select c.id from comments c join visible v on c.parent=v.id where c.status='approved')
 select c.* from comments c join visible v on c.id=v.id;
create table friends(id integer primary key autoincrement,name text,url text,description text,logo text,priority integer,enabled integer);
create table social(id integer primary key,links integer,board integer,replies integer,review integer,boardReview integer,linksIntro text,boardIntro text);
insert into social values(1,1,1,1,1,1,'在这里遇见更多有趣的独立站点。','路过这里，留句话吧。欢迎分享近况、想法和建议。');
pragma user_version=4;`

type Options struct {
	Links, Board, Replies, Review, BoardReview bool
	LinksIntro, BoardIntro                     string
}
type Reader interface{ QueryRow(string, ...any) *sql.Row }

func ReadOptions(db Reader) (o Options, e error) {
	e = db.QueryRow("select links,board,replies,review,boardReview,linksIntro,boardIntro from social where id=1").Scan(&o.Links, &o.Board, &o.Replies, &o.Review, &o.BoardReview, &o.LinksIntro, &o.BoardIntro)
	return
}

type Friend struct {
	ID, Priority                 int
	Name, URL, Description, Logo string
	Enabled                      bool
}

func Friends(db *sql.DB, admin bool) ([]Friend, error) {
	rows, e := db.Query("select id,name,url,description,logo,priority,enabled from friends where ? or (enabled and (select links from social where id=1)) order by priority desc,id desc", admin)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	list := []Friend{}
	for rows.Next() {
		var f Friend
		if e = rows.Scan(&f.ID, &f.Name, &f.URL, &f.Description, &f.Logo, &f.Priority, &f.Enabled); e != nil {
			return nil, e
		}
		list = append(list, f)
	}
	return list, rows.Err()
}

var Closed = errors.New("closed")
var Slow = errors.New("slow")
var BadParent = errors.New("bad parent")

func Submit(db *sql.DB, c Comment, who string) (string, error) {
	tx, e := db.Begin()
	if e != nil {
		return "", e
	}
	defer tx.Rollback()
	o, e := ReadOptions(tx)
	if e != nil {
		return "", e
	}
	if c.Author {
		if c.Parent <= 0 {
			return "", Invalid
		}
		if e = tx.QueryRow("select post from comments where id=?", c.Parent).Scan(&c.Post); e != nil {
			return "", e
		}
	} else if c.Parent != 0 && !o.Replies || c.Post == -3 && !o.Board {
		return "", Closed
	}
	if c.Post != -3 {
		var id int
		if e = tx.QueryRow("select id from posts where id=? and published=1", c.Post).Scan(&id); e != nil {
			return "", e
		}
	}
	if c.Parent != 0 {
		var exists bool
		if e = tx.QueryRow("select exists(select 1 from public_comments where id=? and post=?)", c.Parent, c.Post).Scan(&exists); e != nil {
			return "", e
		}
		if !exists {
			return "", BadParent
		}
	}
	now := time.Now().Unix()
	status := "approved"
	if !c.Author {
		var recent bool
		if e = tx.QueryRow("select exists(select 1 from comments where visitor=? and created>?)", who, now-15).Scan(&recent); e != nil {
			return "", e
		}
		if recent {
			return "", Slow
		}
		if (c.Post == -3 && o.BoardReview) || (c.Post > 0 && o.Review) {
			status = "pending"
		}
	}
	if _, e = tx.Exec("insert into comments(post,visitor,name,body,created,status,parent,author) values(?,?,?,?,?,?,?,?)", c.Post, who, c.Name, c.Body, now, status, c.Parent, c.Author); e != nil {
		return "", e
	}
	return status, tx.Commit()
}
