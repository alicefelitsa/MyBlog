package controllers

import (
	"folio/models"
	"github.com/gin-gonic/gin"
	"net/url"
	"strconv"
	"strings"
)

func (h *Handlers) submit(x *gin.Context, author bool) {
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
	status, e := models.Submit(h.db, models.Comment{Post: x.GetInt("id"), Name: v.Name, Body: v.Body, Parent: v.Parent, Author: author}, who)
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

func safeURL(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Hostname() != "" && u.User == nil && !strings.Contains(raw, "\\") && len(raw) <= 2048
}

func (h *Handlers) Links(admin bool) gin.HandlerFunc {
	return func(x *gin.Context) {
		items, e := models.Friends(h.db, admin)
		respond(x, items, e)
	}
}

func (h *Handlers) Social(x *gin.Context) {
	o, e := models.ReadOptions(h.db)
	respond(x, o, e)
}

func (h *Handlers) SaveSocial(x *gin.Context) {
	var o models.Options
	if x.ShouldBindJSON(&o) != nil {
		reject(x, 400, "请检查互动设置")
		return
	}
	if len([]rune(o.BoardIntro)) > 500 {
		invalidField(x, "BoardIntro", "留言板介绍最多 500 字")
		return
	}
	if len([]rune(o.LinksIntro)) > 500 {
		invalidField(x, "LinksIntro", "友链页介绍最多 500 字")
		return
	}
	finish(x, h.db, "update social set links=?,board=?,replies=?,review=?,boardReview=?,linksIntro=?,boardIntro=? where id=1", o.Links, o.Board, o.Replies, o.Review, o.BoardReview, o.LinksIntro, o.BoardIntro)
}

func (h *Handlers) SaveLink(x *gin.Context) {
	var f models.Friend
	if x.ShouldBindJSON(&f) != nil {
		reject(x, 400, "请检查友链表单格式和排序值")
		return
	}
	f.Name = strings.TrimSpace(f.Name)
	f.URL = strings.TrimSpace(f.URL)
	f.Logo = strings.TrimSpace(f.Logo)
	switch {
	case f.Name == "" || len([]rune(f.Name)) > 60:
		invalidField(x, "Name", "站点名称须为 1 至 60 字")
		return
	case !safeURL(f.URL):
		invalidField(x, "URL", "请填写完整的 HTTP 或 HTTPS 网址，最多 2048 字节")
		return
	case len([]rune(f.Description)) > 200:
		invalidField(x, "Description", "一句话介绍不能超过 200 字")
		return
	case f.Logo != "" && (!safeURL(f.Logo) || !strings.HasPrefix(f.Logo, "https://")):
		invalidField(x, "Logo", "图标地址须使用完整的 HTTPS 链接，最多 2048 字节")
		return
	}
	args := []any{f.Name, f.URL, f.Description, f.Logo, f.Priority, f.Enabled}
	q := "insert into friends(name,url,description,logo,priority,enabled) values(?,?,?,?,?,?)"
	if id := x.Param("id"); id != "" {
		q = "update friends set name=?,url=?,description=?,logo=?,priority=?,enabled=? where id=?"
		args = append(args, id)
	}
	finish(x, h.db, q, args...)
}

func (h *Handlers) DeleteLink(x *gin.Context) {
	finish(x, h.db, "delete from friends where id=?", x.Param("id"))
}
