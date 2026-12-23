package controllers

import (
	"crypto/rand"
	"crypto/sha256"
	"fmt"
	"folio/models"
	"github.com/gin-gonic/gin"
	"net/http"
	"strconv"
	"strings"
)

func visitor(x *gin.Context) string {
	id, e := x.Cookie("blog_visitor")
	if e != nil || len(id) != 32 {
		id = fmt.Sprintf("%x", []byte(rand.Text())[:16])
		x.SetSameSite(http.SameSiteLaxMode)
		x.SetCookie("blog_visitor", id, 365*86400, "", "", x.Request.TLS != nil, true)
	}
	return fmt.Sprintf("%x", sha256.Sum256([]byte(id)))
}

func (h *Handlers) Comment(x *gin.Context) {
	h.submit(x, false)
}

func (h *Handlers) Reply(x *gin.Context) {
	h.submit(x, true)
}

func (h *Handlers) Visit(x *gin.Context) {
	var v struct{ Path string }
	if x.ShouldBindJSON(&v) != nil {
		x.Status(400)
		return
	}
	page, ok := map[string]int{"/": 0, "/archive": -1, "/about": -2, "/guestbook": -3, "/links": -4}[v.Path]
	if !ok {
		id, e := strconv.Atoi(strings.TrimPrefix(v.Path, "/post/"))
		if e != nil || id < 1 || v.Path != "/post/"+strconv.Itoa(id) {
			x.Status(404)
			return
		}
		page = id
	}
	if page == -3 || page == -4 {
		o, e := models.ReadOptions(h.db)
		if e != nil {
			respond(x, nil, e)
			return
		}
		if page == -3 && !o.Board || page == -4 && !o.Links {
			x.Status(404)
			return
		}
	}
	result, e := models.Interact(h.db, page, visitor(x), "visit")
	respond(x, result, e)
}

func (h *Handlers) RequirePostID(x *gin.Context) {
	id, e := strconv.Atoi(x.Param("id"))
	if e != nil || id <= 0 {
		x.AbortWithStatus(404)
		return
	}
	x.Set("id", id)
}

func (h *Handlers) Like(x *gin.Context) {
	data, e := models.Interact(h.db, x.GetInt("id"), visitor(x), x.Request.Method)
	respond(x, data, e)
}

func (h *Handlers) Guestbook(x *gin.Context) {
	x.Set("id", -3)
	h.submit(x, false)
}

func (h *Handlers) Comments(x *gin.Context) {
	items, e := models.Comments(h.db, 0)
	respond(x, items, e)
}

func (h *Handlers) ModerateComment(x *gin.Context) {
	var v struct{ Status string }
	if x.ShouldBindJSON(&v) != nil || (v.Status != "pending" && v.Status != "approved" && v.Status != "rejected") {
		x.Status(400)
		return
	}
	finish(x, h.db, "update comments set status=? where id=?", v.Status, x.Param("id"))
}

func (h *Handlers) DeleteComment(x *gin.Context) {
	finish(x, h.db, "delete from comments where id in (with recursive thread(id) as (select id from comments where id=? union all select comments.id from comments join thread on comments.parent=thread.id) select id from thread)", x.Param("id"))
}

func (h *Handlers) Stats(x *gin.Context) {
	days, offset := 1, 0
	switch x.Query("days") {
	case "1":
		if x.Query("offset") == "1" {
			offset = 1
		}
	case "7":
		days = 7
	case "30":
		days = 30
	}
	s, e := models.Dashboard(h.db, days, offset)
	respond(x, s, e)
}
