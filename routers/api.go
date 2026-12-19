package routers

import (
	"folio/controllers"

	"github.com/gin-gonic/gin"
)

func registerAPI(api *gin.RouterGroup, h *controllers.Handlers) {
	api.GET("/posts", h.Posts(false))
	api.GET("/search", h.Search)
	api.POST("/login", h.Login)
	api.GET("/site", h.Site)
	api.GET("/images/:hash", h.Image)
	api.GET("/social", h.Social)
	api.GET("/links", h.Links(false))
	api.POST("/visit", h.Visit)
	api.POST("/guestbook", h.Guestbook)

	post := api.Group("/posts/:id", h.RequirePostID)
	post.PUT("/like", h.Like)
	post.DELETE("/like", h.Like)
	post.POST("/comments", h.Comment)
}
