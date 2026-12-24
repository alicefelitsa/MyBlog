package routers

import (
	"io/fs"
	"net/http"
	"strings"

	"folio/views"

	"github.com/gin-gonic/gin"
)

func registerWeb(r *gin.Engine) {
	assets, err := fs.Sub(views.Dist, "dist/assets")
	if err != nil {
		panic(err)
	}
	static := r.Group("/assets", func(x *gin.Context) {
		name := strings.TrimPrefix(x.Param("filepath"), "/")
		if strings.HasSuffix(name, ".woff2") {
			if _, err := fs.Stat(assets, name); err == nil {
				x.Header("Cache-Control", "public, max-age=31536000, immutable")
			}
		}
	})
	static.StaticFS("", http.FS(assets))
	index, err := views.Dist.ReadFile("dist/index.html")
	if err != nil {
		panic(err)
	}
	for _, path := range []string{"/", "/admin", "/archive", "/search", "/about", "/links", "/guestbook", "/post/:id"} {
		r.GET(path, func(x *gin.Context) { x.Data(200, "text/html; charset=utf-8", index) })
	}
}
