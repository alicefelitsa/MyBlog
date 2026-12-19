package main

import (
	"folio/config"
	"folio/controllers"
	"folio/models"
	"folio/views"
	"github.com/gin-gonic/gin"
	"log"
	"net/http"
	"time"
)

func main() {
	c, e := config.Load()
	if e != nil {
		log.Fatal(e)
	}
	db, e := models.Open(c.Database)
	if e != nil {
		log.Fatal(e)
	}
	defer db.Close()
	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery(), func(x *gin.Context) {
		limit := int64(2 << 20)
		if x.Request.URL.Path == "/api/admin/media" {
			limit = 9 << 20
		}
		x.Request.Body = http.MaxBytesReader(x.Writer, x.Request.Body, limit)
		x.Header("X-Content-Type-Options", "nosniff")
		x.Header("X-Frame-Options", "DENY")
	})
	controllers.Mount(r, db, c)
	views.Mount(r)
	log.Print("Blog http://", c.Listen, "  Admin http://", c.Listen, "/admin")
	s := http.Server{Addr: c.Listen, Handler: r, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 30 * time.Second}
	log.Fatal(s.ListenAndServe())
}
