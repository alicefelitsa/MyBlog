package controllers

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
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
func community(api, a *gin.RouterGroup, db *sql.DB) {
	social(api, a, db)
	api.POST("/visit", func(x *gin.Context) {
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
			o, e := models.ReadOptions(db)
			if e != nil {
				respond(x, nil, e)
				return
			}
			if page == -3 && !o.Board || page == -4 && !o.Links {
				x.Status(404)
				return
			}
		}
		result, e := models.Interact(db, page, visitor(x), "visit")
		respond(x, result, e)
	})
	post := api.Group("/posts/:id", func(x *gin.Context) {
		id, e := strconv.Atoi(x.Param("id"))
		if e != nil || id <= 0 {
			x.AbortWithStatus(404)
			return
		}
		x.Set("id", id)
	})
	like := func(x *gin.Context) {
		data, e := models.Interact(db, x.GetInt("id"), visitor(x), x.Request.Method)
		respond(x, data, e)
	}
	post.PUT("/like", like)
	post.DELETE("/like", like)
	post.POST("/comments", submit(db, false))
	api.POST("/guestbook", func(x *gin.Context) { x.Set("id", -3); submit(db, false)(x) })
	a.POST("/comments/:id/reply", submit(db, true))
	a.GET("/comments", func(x *gin.Context) { items, e := models.Comments(db, 0); respond(x, items, e) })
	a.PUT("/comments/:id", func(x *gin.Context) {
		var v struct{ Status string }
		if x.ShouldBindJSON(&v) != nil || (v.Status != "pending" && v.Status != "approved" && v.Status != "rejected") {
			x.Status(400)
			return
		}
		finish(x, db, "update comments set status=? where id=?", v.Status, x.Param("id"))
	})
	a.DELETE("/comments/:id", func(x *gin.Context) {
		finish(x, db, "delete from comments where id in (with recursive thread(id) as (select id from comments where id=? union all select comments.id from comments join thread on comments.parent=thread.id) select id from thread)", x.Param("id"))
	})
	a.GET("/stats", func(x *gin.Context) {
		days := 7
		if x.Query("days") == "30" {
			days = 30
		}
		s, e := models.Dashboard(db, days)
		respond(x, s, e)
	})
}
