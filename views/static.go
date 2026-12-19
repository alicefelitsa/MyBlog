package views

import (
	"embed"
	"github.com/gin-gonic/gin"
	"io/fs"
	"net/http"
)

//go:embed dist
var dist embed.FS

func Mount(r *gin.Engine) {
	assets, _ := fs.Sub(dist, "dist/assets")
	r.StaticFS("/assets", http.FS(assets))
	b, _ := dist.ReadFile("dist/index.html")
	for _, path := range []string{"/", "/admin", "/archive", "/search", "/about", "/links", "/guestbook", "/post/:id"} {
		r.GET(path, func(x *gin.Context) { x.Data(200, "text/html; charset=utf-8", b) })
	}
}
