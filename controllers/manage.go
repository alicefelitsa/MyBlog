package controllers

import (
	"bytes"
	"database/sql"
	"encoding/json"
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

func invalidField(x *gin.Context, field, message string) {
	x.JSON(400, gin.H{"field": field, "message": message})
}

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

func (h *Handlers) BatchDelete(x *gin.Context) {
	var ids []string
	if x.ShouldBindJSON(&ids) != nil {
		respond(x, nil, models.Invalid)
		return
	}
	respond(x, true, models.BatchDelete(h.db, x.Param("list"), ids))
}

func (h *Handlers) Site(x *gin.Context) {
	site := map[string]string{"title": h.config.Name, "description": "", "footer": "", "icp": "", "homePageSize": "12", "archivePageSize": "30", "name": h.config.Name, "bio": h.config.Bio, "about": h.config.About, "github": h.config.Github, "email": h.config.Email, "avatar": ""}
	var raw string
	e := h.db.QueryRow("select data from settings where id=1").Scan(&raw)
	if e == nil {
		e = json.Unmarshal([]byte(raw), &site)
	} else if e == sql.ErrNoRows {
		e = nil
	}
	if site != nil {
		site["domain"], _ = siteOrigin(site["domain"])
	}
	respond(x, site, e)
}

func (h *Handlers) SaveSite(x *gin.Context) {
	var data map[string]string
	if x.ShouldBindJSON(&data) != nil {
		respond(x, nil, models.Invalid)
		return
	}
	limits := map[string]int{"domain": 300, "title": 32, "description": 200, "footer": 100, "icp": 64, "homePageSize": 3, "archivePageSize": 3, "name": 24, "bio": 100, "about": 5000, "email": 254, "github": 500, "avatar": 100}
	for k, v := range data {
		v = strings.TrimSpace(v)
		data[k] = v
		if limits[k] == 0 || len([]rune(v)) > limits[k] {
			invalidField(x, k, "字段过长或不支持")
			return
		}
	}
	origin, valid := siteOrigin(data["domain"])
	if !valid {
		invalidField(x, "domain", "请填写有效的站点域名，如 https://blog.example.com，不含路径或参数")
		return
	}
	data["domain"] = origin
	for key, label := range map[string]string{"homePageSize": "首页", "archivePageSize": "全部文章"} {
		v, ok := data[key]
		if !ok {
			continue
		}
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 100 {
			invalidField(x, key, label+"每页文章数须为 1 至 100 的整数")
			return
		}
		data[key] = strconv.Itoa(n)
	}
	if data["title"] == "" {
		invalidField(x, "title", "请填写站点名称")
		return
	}
	if data["name"] == "" {
		invalidField(x, "name", "请填写昵称")
		return
	}
	if v := data["email"]; v != "" {
		addr, e := mail.ParseAddress(v)
		if e != nil || addr.Address != v {
			invalidField(x, "email", "邮箱格式不正确")
			return
		}
	}
	if v := data["github"]; v != "" {
		u, e := url.Parse(v)
		if e != nil || u.Scheme != "https" || u.Hostname() == "" {
			invalidField(x, "github", "请填写完整的 HTTPS 链接")
			return
		}
	}
	if err := models.SaveSite(h.db, data); err == models.Invalid {
		invalidField(x, "avatar", "头像不存在，请重新选择")
	} else {
		respond(x, data, err)
	}
}

func (h *Handlers) Terms(x *gin.Context) {
	t, e := models.Terms(h.db)
	respond(x, t, e)
}

func (h *Handlers) ChangeTerm(x *gin.Context) {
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
	respond(x, true, models.ChangeTerm(h.db, t, del))
}

func (h *Handlers) Image(x *gin.Context) {
	path, err := models.MediaPath(h.db, x.Request.URL.Path)
	if err != nil {
		x.Status(404)
		return
	}
	x.Header("Cache-Control", "public, max-age=86400, immutable")
	x.File(path)
}

func (h *Handlers) Media(x *gin.Context) {
	rows, e := h.db.Query("select url from media order by rowid desc")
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
}

func (h *Handlers) DeleteMedia(x *gin.Context) {
	respond(x, true, models.BatchDelete(h.db, "media", []string{"/api/images/" + x.Param("hash")}))
}

func (h *Handlers) UploadMedia(x *gin.Context) {
	select {
	case h.uploadSlots <- struct{}{}:
		defer func() { <-h.uploadSlots }()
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
	info, _, e := image.DecodeConfig(bytes.NewReader(b))
	if e != nil || info.Width <= 0 || info.Height <= 0 || int64(info.Width)*int64(info.Height) > 20000000 {
		reject(x, 400, "仅支持 2000 万像素以内的 PNG、JPEG 或 GIF")
		return
	}
	if _, _, e = image.Decode(bytes.NewReader(b)); e != nil {
		reject(x, 400, "图片无法解码")
		return
	}
	src, e := models.SaveMedia(h.db, b)
	respond(x, src, e)
}
