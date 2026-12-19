package controllers

import (
	"database/sql"
	"folio/models"
	"github.com/gin-gonic/gin"
	"net/url"
	"strconv"
	"strings"
)

func submit(db *sql.DB, author bool) gin.HandlerFunc {
	return func(x *gin.Context) {
		var v struct {
			Name, Body string
			Parent     int
		}
		if x.ShouldBindJSON(&v) != nil {
			x.Status(400)
			return
		}
		v.Name = strings.TrimSpace(v.Name)
		v.Body = strings.TrimSpace(v.Body)
		who := "owner"
		if author {
			v.Name = "博主"
			v.Parent, _ = strconv.Atoi(x.Param("id"))
		} else {
			who = visitor(x)
		}
		if v.Name == "" || v.Body == "" || len([]rune(v.Name)) > 32 || len([]rune(v.Body)) > 1000 {
			reject(x, 400, "昵称限 1–32 字，内容限 1–1000 字")
			return
		}
		status, e := models.Submit(db, models.Comment{Post: x.GetInt("id"), Name: v.Name, Body: v.Body, Parent: v.Parent, Author: author}, who)
		switch e {
		case nil:
			x.JSON(201, gin.H{"status": status})
		case models.Slow:
			reject(x, 429, "提交频繁，请等 15 秒再试")
		case models.Closed:
			reject(x, 403, "此功能已关闭")
		case models.BadParent:
			reject(x, 409, "只能回复同一页面下已公开的内容")
		default:
			respond(x, nil, e)
		}
	}
}
func safeURL(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" && u.User == nil && !strings.Contains(raw, "\\") && len(raw) <= 2048
}
func social(api, a *gin.RouterGroup, db *sql.DB) {
	api.GET("/social", func(x *gin.Context) { o, e := models.ReadOptions(db); respond(x, o, e) })
	a.PUT("/social", func(x *gin.Context) {
		var o models.Options
		if x.ShouldBindJSON(&o) != nil || len([]rune(o.BoardIntro)) > 500 || len([]rune(o.LinksIntro)) > 500 {
			reject(x, 400, "页面介绍最多 500 字")
			return
		}
		finish(x, db, "update social set links=?,board=?,replies=?,review=?,boardReview=?,linksIntro=?,boardIntro=? where id=1", o.Links, o.Board, o.Replies, o.Review, o.BoardReview, o.LinksIntro, o.BoardIntro)
	})
	list := func(admin bool) gin.HandlerFunc {
		return func(x *gin.Context) { items, e := models.Friends(db, admin); respond(x, items, e) }
	}
	api.GET("/links", list(false))
	a.GET("/links", list(true))
	save := func(x *gin.Context) {
		var f models.Friend
		if x.ShouldBindJSON(&f) != nil {
			reject(x, 400, "请检查表单和排序值")
			return
		}
		f.Name = strings.TrimSpace(f.Name)
		f.URL = strings.TrimSpace(f.URL)
		f.Logo = strings.TrimSpace(f.Logo)
		if f.Name == "" || len([]rune(f.Name)) > 60 || len([]rune(f.Description)) > 200 || !safeURL(f.URL) || (f.Logo != "" && (!safeURL(f.Logo) || !strings.HasPrefix(f.Logo, "https://"))) {
			reject(x, 400, "请填写站点名称和完整网址，图标须使用 HTTPS 链接")
			return
		}
		args := []any{f.Name, f.URL, f.Description, f.Logo, f.Priority, f.Enabled}
		q := "insert into friends(name,url,description,logo,priority,enabled) values(?,?,?,?,?,?)"
		if id := x.Param("id"); id != "" {
			q = "update friends set name=?,url=?,description=?,logo=?,priority=?,enabled=? where id=?"
			args = append(args, id)
		}
		finish(x, db, q, args...)
	}
	a.POST("/links", save)
	a.PUT("/links/:id", save)
	a.DELETE("/links/:id", func(x *gin.Context) { finish(x, db, "delete from friends where id=?", x.Param("id")) })
}
