package controllers

import (
	"database/sql"
	"folio/config"
	"folio/models"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"strconv"
	"strings"
	"sync"
	"time"
)

func Mount(r *gin.Engine, db *sql.DB, c config.Config) {
	api := r.Group("/api")

	list := func(admin bool) gin.HandlerFunc {
		return func(x *gin.Context) {
			posts, e := models.List(db, admin)
			if e != nil {
				x.Status(500)
				return
			}
			x.JSON(200, posts)
		}
	}
	api.GET("/posts", list(false))
	api.GET("/search", func(x *gin.Context) {
		q := strings.TrimSpace(x.Query("q"))
		category, e := strconv.Atoi(x.DefaultQuery("category", "0"))
		if e != nil || category < 0 || len([]rune(q)) > 100 {
			reject(x, 400, "请检查搜索关键词和分类")
			return
		}
		page, _ := strconv.Atoi(x.Query("page"))
		result, err := models.Search(x.Request.Context(), db, q, category, page, x.Query("quick") == "1")
		respond(x, result, err)
	})
	var auth sync.RWMutex
	slots := make(chan struct{}, 2)
	api.POST("/login", func(x *gin.Context) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			x.Status(429)
			return
		}
		auth.RLock()
		defer auth.RUnlock()
		var v struct{ User, Password string }
		if x.ShouldBindJSON(&v) != nil || bcrypt.CompareHashAndPassword(c.Hash, []byte(v.Password)) != nil || v.User != c.Admin {
			x.Status(401)
			return
		}
		token, e := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{Subject: c.Admin, ExpiresAt: jwt.NewNumericDate(time.Now().Add(8 * time.Hour))}).SignedString(c.Key)
		if e != nil {
			x.Status(500)
			return
		}
		x.JSON(200, gin.H{"token": token})
	})
	a := api.Group("/admin", func(x *gin.Context) {
		auth.RLock()
		defer auth.RUnlock()
		s, ok := strings.CutPrefix(x.GetHeader("Authorization"), "Bearer ")
		t, e := jwt.Parse(s, func(t *jwt.Token) (any, error) { return c.Key, nil }, jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired(), jwt.WithSubject(c.Admin))
		if !ok || e != nil || !t.Valid {
			x.AbortWithStatus(401)
		}
	})
	a.GET("/account", func(x *gin.Context) { x.JSON(200, gin.H{"user": c.Admin, "minBytes": c.MinPasswordBytes()}) })
	a.PUT("/password", func(x *gin.Context) {
		var v struct{ Current, Next string }
		if x.ShouldBindJSON(&v) != nil || !c.ValidPassword(v.Next) || strings.TrimSpace(v.Next) == "" {
			reject(x, 400, "请检查新密码长度及内容")
			return
		}
		auth.Lock()
		defer auth.Unlock()
		if bcrypt.CompareHashAndPassword(c.Hash, []byte(v.Current)) != nil {
			reject(x, 403, "当前密码不正确")
			return
		}
		if v.Current == v.Next {
			reject(x, 400, "新密码不能与当前密码相同")
			return
		}
		if e := c.ReplacePassword(v.Next); e != nil {
			reject(x, 500, "密码保存失败，请检查凭据文件权限")
			return
		}
		x.JSON(200, true)
	})
	manage(api, a, db, c)
	community(api, a, db)
	a.GET("/posts", list(true))
	a.PUT("/posts/publication", func(x *gin.Context) {
		var v struct {
			IDs       []int
			Published *bool
		}
		if x.ShouldBindJSON(&v) != nil || v.Published == nil {
			reject(x, 400, "请选择文章并指定发布状态")
			return
		}
		respond(x, true, models.SetPublication(db, v.IDs, *v.Published))
	})
	save := func(x *gin.Context) {
		var p models.Post
		if x.ShouldBindJSON(&p) != nil || strings.TrimSpace(p.Title) == "" || strings.TrimSpace(p.Category) == "" || strings.TrimSpace(p.Body) == "" {
			x.Status(400)
			return
		}
		if _, e := time.Parse("2006-01-02", p.Date); e != nil {
			x.Status(400)
			return
		}
		respond(x, true, models.Save(db, p, x.Param("id")))
	}
	a.POST("/posts", save)
	a.PUT("/posts/:id", save)
	a.DELETE("/posts/:id", func(x *gin.Context) { finish(x, db, "delete from posts where id=?", x.Param("id")) })
}
func finish(x *gin.Context, db *sql.DB, q string, args ...any) {
	res, e := db.Exec(q, args...)
	if e != nil {
		x.Status(500)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		x.Status(404)
		return
	}
	x.JSON(200, true)
}
