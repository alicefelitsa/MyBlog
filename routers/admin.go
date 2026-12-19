package routers

import (
	"folio/controllers"

	"github.com/gin-gonic/gin"
)

func registerAdmin(admin *gin.RouterGroup, h *controllers.Handlers) {
	admin.GET("/backup", h.Backup)
	admin.POST("/restore", h.PreviewRestore)
	admin.POST("/restore/confirm", h.ConfirmRestore)
	admin.Use(h.DuringNormalOperation)
	admin.GET("/account", h.Account)
	admin.PUT("/password", h.ChangePassword)
	admin.PUT("/site", h.SaveSite)
	admin.PUT("/social", h.SaveSocial)
	admin.GET("/stats", h.Stats)
	admin.POST("/batch-delete/:list", h.BatchDelete)

	admin.GET("/posts", h.Posts(true))
	admin.PUT("/posts/publication", h.SetPublication)
	admin.POST("/posts", h.SavePost)
	admin.POST("/posts/import", h.ImportPosts)
	admin.POST("/posts/discussion", h.AddDiscussion)
	admin.PUT("/posts/:id", h.SavePost)
	admin.DELETE("/posts/:id", h.DeletePost)

	admin.GET("/terms", h.Terms)
	admin.POST("/terms", h.ChangeTerm)
	admin.PUT("/terms/:id", h.ChangeTerm)
	admin.DELETE("/terms/:id", h.ChangeTerm)

	admin.GET("/media", h.Media)
	admin.POST("/media", h.UploadMedia)
	admin.DELETE("/media/:hash", h.DeleteMedia)

	admin.GET("/links", h.Links(true))
	admin.POST("/links", h.SaveLink)
	admin.PUT("/links/:id", h.SaveLink)
	admin.DELETE("/links/:id", h.DeleteLink)

	admin.GET("/comments", h.Comments)
	admin.POST("/comments/:id/reply", h.Reply)
	admin.PUT("/comments/:id", h.ModerateComment)
	admin.DELETE("/comments/:id", h.DeleteComment)
}
