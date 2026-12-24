package controllers

import (
	"database/sql"
	"folio/models"
	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"golang.org/x/crypto/bcrypt"
	"strconv"
	"strings"
	"time"
)

func (h *Handlers) Posts(admin bool) gin.HandlerFunc {
	return func(x *gin.Context) {
		posts, e := models.List(h.db, admin)
		if e != nil {
			x.Status(500)
			return
		}
		x.JSON(200, posts)
	}
}

func (h *Handlers) Search(x *gin.Context) {
	q := strings.TrimSpace(x.Query("q"))
	category, e := strconv.Atoi(x.DefaultQuery("category", "0"))
	if e != nil || category < 0 || len([]rune(q)) > 100 {
		reject(x, 400, "请检查搜索关键词和分类")
		return
	}
	page, _ := strconv.Atoi(x.Query("page"))
	result, err := models.Search(x.Request.Context(), h.db, q, category, page, x.Query("quick") == "1")
	respond(x, result, err)
}

func (h *Handlers) Login(x *gin.Context) {
	select {
	case h.loginSlots <- struct{}{}:
		defer func() { <-h.loginSlots }()
	default:
		x.Status(429)
		return
	}
	h.auth.RLock()
	defer h.auth.RUnlock()
	var v struct{ User, Password string }
	if x.ShouldBindJSON(&v) != nil || bcrypt.CompareHashAndPassword(h.config.Hash, []byte(v.Password)) != nil || v.User != h.config.Admin {
		x.Status(401)
		return
	}
	token, e := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{Subject: h.config.Admin, ExpiresAt: jwt.NewNumericDate(time.Now().Add(8 * time.Hour))}).SignedString(h.config.Key)
	if e != nil {
		x.Status(500)
		return
	}
	x.JSON(200, gin.H{"token": token})
}

func (h *Handlers) RequireAdmin(x *gin.Context) {
	h.auth.RLock()
	defer h.auth.RUnlock()
	s, ok := strings.CutPrefix(x.GetHeader("Authorization"), "Bearer ")
	t, e := jwt.Parse(s, func(t *jwt.Token) (any, error) { return h.config.Key, nil }, jwt.WithValidMethods([]string{"HS256"}), jwt.WithExpirationRequired(), jwt.WithSubject(h.config.Admin))
	if !ok || e != nil || !t.Valid {
		x.AbortWithStatus(401)
	}
}

func (h *Handlers) Account(x *gin.Context) {
	x.JSON(200, gin.H{"user": h.config.Admin, "minBytes": h.config.MinPasswordBytes()})
}

func (h *Handlers) ChangePassword(x *gin.Context) {
	var v struct{ Current, Next string }
	if x.ShouldBindJSON(&v) != nil || !h.config.ValidPassword(v.Next) || strings.TrimSpace(v.Next) == "" {
		reject(x, 400, "请检查新密码长度及内容")
		return
	}
	h.auth.Lock()
	defer h.auth.Unlock()
	if bcrypt.CompareHashAndPassword(h.config.Hash, []byte(v.Current)) != nil {
		reject(x, 403, "当前密码不正确")
		return
	}
	if v.Current == v.Next {
		reject(x, 400, "新密码不能与当前密码相同")
		return
	}
	if e := h.config.ReplacePassword(v.Next); e != nil {
		reject(x, 500, "密码保存失败，请检查凭据文件权限")
		return
	}
	x.JSON(200, true)
}

func (h *Handlers) SetPublication(x *gin.Context) {
	var v struct {
		IDs       []int
		Published *bool
	}
	if x.ShouldBindJSON(&v) != nil || v.Published == nil {
		reject(x, 400, "请选择文章并指定发布状态")
		return
	}
	respond(x, true, models.SetPublication(h.db, v.IDs, *v.Published))
}

func (h *Handlers) SavePost(x *gin.Context) {
	var p models.Post
	if x.ShouldBindJSON(&p) != nil {
		x.Status(400)
		return
	}
	if strings.TrimSpace(p.Title) == "" {
		invalidField(x, "Title", "请填写文章标题")
		return
	}
	if strings.TrimSpace(p.Body) == "" {
		invalidField(x, "Body", "请填写文章正文")
		return
	}
	if strings.TrimSpace(p.Category) == "" {
		invalidField(x, "Category", "请选择有效分类")
		return
	}
	if _, e := time.Parse("2006-01-02", p.Date); e != nil {
		invalidField(x, "Date", "请选择有效日期")
		return
	}
	switch err := models.Save(h.db, p, x.Param("id")); err {
	case models.InvalidCategory:
		invalidField(x, "Category", "分类不存在，请重新选择")
	case models.InvalidCover:
		invalidField(x, "Cover", "封面不存在，请重新选择")
	case models.Invalid:
		invalidField(x, "Tags", "请重新选择有效标签，公开发布需 2～3 个不同标签")
	default:
		respond(x, true, err)
	}
}

func (h *Handlers) DeletePost(x *gin.Context) {
	finish(x, h.db, "delete from posts where id=?", x.Param("id"))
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
