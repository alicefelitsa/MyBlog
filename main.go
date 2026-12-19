package main

import (
	"folio/config"
	"folio/models"
	"folio/routers"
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
	r := routers.New(db, c)
	log.Print("Blog http://", c.Listen, "  Admin http://", c.Listen, "/admin")
	s := http.Server{Addr: c.Listen, Handler: r, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 20 * time.Second, WriteTimeout: 30 * time.Second}
	log.Fatal(s.ListenAndServe())
}
