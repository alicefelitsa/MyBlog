package models

import (
	"database/sql"
	"time"
)

const communitySchema = `
create table traffic(day text,page integer,visitor text,hits integer,primary key(day,page,visitor)) without rowid;
create index traffic_page on traffic(page,day);
create table likes(post integer,visitor text,day text,primary key(post,visitor)) without rowid;
create table comments(id integer primary key autoincrement,post integer,visitor text,name text,body text,created integer,status text default 'pending');
create index comments_post on comments(post,status);
create index comments_visitor on comments(visitor,created);
create trigger cleanup_community after delete on posts begin
 delete from comments where post=old.id;
 delete from likes where post=old.id;
end;
pragma user_version=3;`

var zone = time.FixedZone("UTC+8", 8*3600)

func today() time.Time { return time.Now().In(zone) }

type Comment struct {
	ID, Post, Parent                int
	Author, Visible                 bool
	Target, Quote                   string
	Name, Body, Status, Title, Date string
}

func Comments(db *sql.DB, post int) ([]Comment, error) {
	source := "comments"
	visible := "c.id in (select id from public_comments) and (case when c.post=-3 then (select board from social where id=1) else coalesce(p.published,0) end)"
	if post != 0 {
		source = "public_comments"
		visible = "1"
	}
	q := "select c.id,c.post,c.name,c.body,c.status,coalesce(p.title,'留言板'),c.created,c.parent,c.author,coalesce(t.name,''),coalesce(t.body,'')," + visible + " from " + source + " c left join posts p on p.id=c.post left join comments t on t.id=c.parent"
	if post != 0 {
		q += " where c.post=? and (c.post=-3 or p.published=1)"
	} else {
		q += " where ?=0"
	}
	rows, e := db.Query(q+" order by c.id desc", post)
	if e != nil {
		return nil, e
	}
	defer rows.Close()
	list := []Comment{}
	for rows.Next() {
		var c Comment
		var created int64
		if e = rows.Scan(&c.ID, &c.Post, &c.Name, &c.Body, &c.Status, &c.Title, &created, &c.Parent, &c.Author, &c.Target, &c.Quote, &c.Visible); e != nil {
			return nil, e
		}
		c.Date = time.Unix(created, 0).In(zone).Format("2006-01-02 15:04")
		list = append(list, c)
	}
	return list, rows.Err()
}

type Interaction struct {
	Likes, Views int
	Liked        bool
	Comments     []Comment
}

func Interact(db *sql.DB, page int, visitor, action string) (out Interaction, e error) {
	tx, e := db.Begin()
	if e != nil {
		return
	}
	defer tx.Rollback()
	if page > 0 {
		var id int
		e = tx.QueryRow("select id from posts where id=? and published=1", page).Scan(&id)
		if e != nil {
			return
		}
	}
	day := today().Format(time.DateOnly)
	switch action {
	case "visit":
		_, e = tx.Exec("insert into traffic values(?,?,?,1) on conflict(day,page,visitor) do update set hits=hits+1", day, page, visitor)
	case "PUT":
		_, e = tx.Exec("insert or ignore into likes values(?,?,?)", page, visitor, day)
	case "DELETE":
		_, e = tx.Exec("delete from likes where post=? and visitor=?", page, visitor)
	}
	if e != nil {
		return
	}
	if page > 0 {
		e = tx.QueryRow("select (select coalesce(sum(hits),0) from traffic where page=?),count(*),coalesce(max(visitor=?),0) from likes where post=?", page, visitor, page).Scan(&out.Views, &out.Likes, &out.Liked)
		if e != nil {
			return
		}
	}
	e = tx.Commit()
	if e == nil && (page > 0 || page == -3) && action == "visit" {
		out.Comments, e = Comments(db, page)
	}
	return
}

type Point struct {
	Day           string
	PV, UV, Reads int
}
type Ranking struct {
	Title string
	Reads int
}
type Stats struct {
	PV, UV, Reads, Likes, Comments, Pending int
	Trend                                   []Point
	Top                                     []Ranking
}

func Dashboard(db *sql.DB, days, offset int) (s Stats, e error) {
	now := today()
	end := time.Date(now.Year(), now.Month(), now.Day()+1-offset, 0, 0, 0, 0, zone)
	start := end.AddDate(0, 0, -days)
	since, until := start.Format(time.DateOnly), end.Format(time.DateOnly)
	tx, e := db.Begin()
	if e != nil {
		return
	}
	defer tx.Rollback()
	e = tx.QueryRow(`select coalesce(sum(hits),0),count(distinct visitor),coalesce(sum(case when page>0 then hits else 0 end),0),
 (select count(*) from likes where day>=? and day<?),
 (select count(*) from comments where author=0 and created>=? and created<?),
 (select count(*) from comments where status='pending') from traffic where day>=? and day<?`,
		since, until, start.Unix(), end.Unix(), since, until).Scan(&s.PV, &s.UV, &s.Reads, &s.Likes, &s.Comments, &s.Pending)
	if e != nil {
		return
	}
	rows, e := tx.Query("select day,sum(hits),count(distinct visitor),sum(case when page>0 then hits else 0 end) from traffic where day>=? and day<? group by day", since, until)
	if e != nil {
		return
	}
	defer rows.Close()
	data := map[string]Point{}
	for rows.Next() {
		var p Point
		if e = rows.Scan(&p.Day, &p.PV, &p.UV, &p.Reads); e != nil {
			return
		}
		data[p.Day] = p
	}
	if e = rows.Err(); e != nil {
		return
	}
	for i := 0; i < days; i++ {
		day := start.AddDate(0, 0, i).Format(time.DateOnly)
		p := data[day]
		p.Day = day
		s.Trend = append(s.Trend, p)
	}
	top, e := tx.Query("select title,sum(hits) from traffic join posts on page=posts.id where day>=? and day<? group by page order by sum(hits) desc,page desc limit 10", since, until)
	if e != nil {
		return
	}
	defer top.Close()
	s.Top = []Ranking{}
	for top.Next() {
		var r Ranking
		if e = top.Scan(&r.Title, &r.Reads); e != nil {
			return
		}
		s.Top = append(s.Top, r)
	}
	e = top.Err()
	return
}
