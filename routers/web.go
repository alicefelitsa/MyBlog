package routers

import (
	"io/fs"
	"net/http"

	"folio/views"

	"github.com/gin-gonic/gin"
)

func registerWeb(r *gin.Engine) {
	assets, err := fs.Sub(views.Dist, "dist/assets")
	if err != nil {
		panic(err)
	}
	r.StaticFS("/assets", http.FS(assets))
	index, err := views.Dist.ReadFile("dist/index.html")
	if err != nil {
		panic(err)
	}
	for _, path := range []string{"/", "/admin", "/archive", "/search", "/about", "/links", "/guestbook", "/post/:id"} {
		r.GET(path, func(x *gin.Context) { x.Data(200, "text/html; charset=utf-8", index) })
	}
}
