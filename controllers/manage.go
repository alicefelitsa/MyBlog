package controllers

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"fmt"
	"folio/config"
	"folio/models"
	"github.com/gin-gonic/gin"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/mail"
	"net/url"
	"strconv"
	"strings"
)

func reject(x *gin.Context, status int, msg string) { x.JSON(status, gin.H{"message": msg}) }
func respond(x *gin.Context, data any, e error) {
	switch e {
	case nil:
		x.JSON(200, data)
	case sql.ErrNoRows:
		reject(x, 404, "内容不存在，请刷新")
	case models.Used:
		reject(x, 409, "仍在使用中，请先移除文章或资料中的引用")
	case models.Duplicate:
		reject(x, 409, "名称已存在")
	case models.Invalid:
		reject(x, 400, "请检查名称、分类、标签或图片是否有效")
	default:
		reject(x, 500, "数据操作失败")
	}
}
func manage(api, a *gin.RouterGroup, db *sql.DB, c config.Config) {
	a.POST("/batch-delete/:list", func(x *gin.Context) {
		var ids []string
		if x.ShouldBindJSON(&ids) != nil {
			respond(x, nil, models.Invalid)
			return
		}
		respond(x, true, models.BatchDelete(db, x.Param("list"), ids))
	})
	api.GET("/site", func(x *gin.Context) {
		site := map[string]string{"title": c.Name, "description": "", "footer": "", "icp": "", "homePageSize": "12", "archivePageSize": "30", "name": c.Name, "bio": c.Bio, "about": c.About, "github": c.Github, "email": c.Email, "avatar": ""}
		var raw string
		e := db.QueryRow("select data from settings where id=1").Scan(&raw)
		if e == nil {
			e = json.Unmarshal([]byte(raw), &site)
		} else if e == sql.ErrNoRows {
			e = nil
		}
		respond(x, site, e)
	})
	a.PUT("/site", func(x *gin.Context) {
		var data map[string]string
		if x.ShouldBindJSON(&data) != nil {
			respond(x, nil, models.Invalid)
			return
		}
		limits := map[string]int{"title": 32, "description": 200, "footer": 100, "icp": 64, "homePageSize": 3, "archivePageSize": 3, "name": 24, "bio": 100, "about": 5000, "email": 254, "github": 500, "avatar": 100}
		for k, v := range data {
			v = strings.TrimSpace(v)
			data[k] = v
			if limits[k] == 0 || len([]rune(v)) > limits[k] {
				reject(x, 400, "字段过长或不支持")
				return
			}
		}
		for key, label := range map[string]string{"homePageSize": "首页", "archivePageSize": "全部文章"} {
			v, ok := data[key]
			if !ok {
				continue
			}
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > 100 {
				reject(x, 400, label+"每页文章数须为 1 至 100 的整数")
				return
			}
			data[key] = strconv.Itoa(n)
		}
		if data["title"] == "" || data["name"] == "" {
			reject(x, 400, "站点名称和昵称不能为空")
			return
		}
		if v := data["email"]; v != "" {
			addr, e := mail.ParseAddress(v)
			if e != nil || addr.Address != v {
				reject(x, 400, "邮箱格式不正确")
				return
			}
		}
		if v := data["github"]; v != "" {
			u, e := url.Parse(v)
			if e != nil || u.Scheme != "https" || u.Hostname() == "" {
				reject(x, 400, "请填写完整的 HTTPS 链接")
				return
			}
		}
		respond(x, data, models.SaveSite(db, data))
	})
	a.GET("/terms", func(x *gin.Context) { t, e := models.Terms(db); respond(x, t, e) })
	term := func(x *gin.Context) {
		var t models.Term
		del := x.Request.Method == "DELETE"
		if !del && x.ShouldBindJSON(&t) != nil {
			respond(x, nil, models.Invalid)
			return
		}
		t.Name = strings.TrimSpace(t.Name)
		if len([]rune(t.Name)) > 32 {
			respond(x, nil, models.Invalid)
			return
		}
		t.ID = 0
		if x.Param("id") != "" {
			id, e := strconv.Atoi(x.Param("id"))
			if e != nil || id <= 0 {
				respond(x, nil, models.Invalid)
				return
			}
			t.ID = id
		}
		respond(x, true, models.ChangeTerm(db, t, del))
	}
	a.POST("/terms", term)
	a.PUT("/terms/:id", term)
	a.DELETE("/terms/:id", term)
	api.GET("/images/:hash", func(x *gin.Context) {
		var data []byte
		var mime string
		if e := db.QueryRow("select mime,bytes from media where url=?", x.Request.URL.Path).Scan(&mime, &data); e != nil {
			x.Status(404)
			return
		}
		x.Header("Cache-Control", "public, max-age=86400, immutable")
		x.Data(200, mime, data)
	})
	a.GET("/media", func(x *gin.Context) {
		rows, e := db.Query("select url from media order by rowid desc")
		if e != nil {
			respond(x, nil, e)
			return
		}
		defer rows.Close()
		list := []string{}
		for rows.Next() {
			var src string
			if e = rows.Scan(&src); e != nil {
				respond(x, nil, e)
				return
			}
			list = append(list, src)
		}
		respond(x, list, rows.Err())
	})
	a.DELETE("/media/:hash", func(x *gin.Context) { respond(x, true, models.RemoveMedia(db, "/api/images/"+x.Param("hash"))) })
	slots := make(chan struct{}, 2)
	a.POST("/media", func(x *gin.Context) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
		default:
			reject(x, 429, "请稍后再上传")
			return
		}
		f, _, e := x.Request.FormFile("file")
		if e != nil {
			reject(x, 400, "请选择不超过 8 MB 的图片")
			return
		}
		defer f.Close()
		b, e := io.ReadAll(io.LimitReader(f, (8<<20)+1))
		if e != nil || len(b) > 8<<20 {
			reject(x, 413, "图片不能超过 8 MB")
			return
		}
		info, kind, e := image.DecodeConfig(bytes.NewReader(b))
		if e != nil || info.Width <= 0 || info.Height <= 0 || int64(info.Width)*int64(info.Height) > 20000000 {
			reject(x, 400, "仅支持 2000 万像素以内的 PNG、JPEG 或 GIF")
			return
		}
		if _, _, e = image.Decode(bytes.NewReader(b)); e != nil {
			reject(x, 400, "图片无法解码")
			return
		}
		src := fmt.Sprintf("/api/images/%x", sha256.Sum256(b))
		_, e = db.Exec("insert or ignore into media values(?,?,?)", src, "image/"+kind, b)
		respond(x, src, e)
	})
}
