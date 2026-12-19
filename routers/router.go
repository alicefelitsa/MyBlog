package routers

import (
	"database/sql"
	"net/http"

	"folio/config"
	"folio/controllers"

	"github.com/gin-gonic/gin"
)

const adminMediaPath = "/api/admin/media"

func New(db *sql.DB, cfg config.Config) *gin.Engine {
	r := gin.New()
	r.Use(gin.Recovery(), func(x *gin.Context) {
		limit := int64(2 << 20)
		if x.Request.URL.Path == "/api/admin/restore" {
			limit = controllers.RestoreLimit
		} else if x.Request.URL.Path == adminMediaPath {
			limit = 9 << 20
		}
		x.Request.Body = http.MaxBytesReader(x.Writer, x.Request.Body, limit)
		x.Header("X-Content-Type-Options", "nosniff")
		x.Header("X-Frame-Options", "DENY")
	})

	h := controllers.New(db, cfg)
	api := r.Group("/api")
	registerAPI(api.Group("", h.DuringNormalOperation), h)
	registerAdmin(api.Group("/admin", h.RequireAdmin), h)
	registerWeb(r)
	return r
}
