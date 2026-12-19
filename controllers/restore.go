package controllers

import (
	"crypto/rand"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"folio/models"
	"github.com/gin-gonic/gin"
)

const RestoreLimit = 2 << 30

type pendingRestore struct {
	id, dir string
	expires time.Time
	timer   *time.Timer
}

func (h *Handlers) clearRestore() {
	if h.pending == nil {
		return
	}
	h.pending.timer.Stop()
	os.RemoveAll(h.pending.dir)
	h.pending = nil
}

// All ordinary API requests finish before the database and image swap.
func (h *Handlers) DuringNormalOperation(x *gin.Context) {
	if !h.site.TryRLock() {
		x.Abort()
		reject(x, 503, "站点正在恢复，请稍后刷新")
		return
	}
	defer h.site.RUnlock()
	x.Next()
}

func (h *Handlers) PreviewRestore(x *gin.Context) {
	if !h.backup.TryLock() {
		reject(x, 409, "备份或恢复正在进行，请稍后重试")
		return
	}
	defer h.backup.Unlock()
	x.Header("Cache-Control", "no-store")
	rc := http.NewResponseController(x.Writer)
	_ = rc.SetReadDeadline(time.Now().Add(30 * time.Minute))
	_ = rc.SetWriteDeadline(time.Now().Add(30 * time.Minute))
	if x.Request.ContentLength > RestoreLimit {
		reject(x, 413, "备份文件不能超过 2 GB")
		return
	}
	if err := os.MkdirAll("backups", 0700); err != nil {
		reject(x, 500, "无法创建备份目录")
		return
	}
	dir, err := os.MkdirTemp("backups", ".restore-*")
	if err != nil {
		reject(x, 500, "无法创建临时目录")
		return
	}
	defer func() {
		if h.pending == nil || h.pending.dir != dir {
			os.RemoveAll(dir)
		}
	}()
	path := filepath.Join(dir, "upload.zip")
	f, err := os.Create(path)
	if err == nil {
		_, err = io.Copy(f, x.Request.Body)
		if closeErr := f.Close(); err == nil {
			err = closeErr
		}
	}
	if err != nil {
		reject(x, 400, "上传失败，请检查文件大小和磁盘空间")
		return
	}
	preview, err := models.CheckRestore(x.Request.Context(), h.db, path, dir)
	if err != nil {
		log.Printf("restore check: %v", err)
		reject(x, 400, "备份校验失败，请使用本站一键备份生成的完整 ZIP，并检查磁盘空间")
		return
	}
	os.Remove(path)
	h.clearRestore()
	id := rand.Text()
	const ttl = 10 * time.Minute
	h.pending = &pendingRestore{id: id, dir: dir, expires: time.Now().Add(ttl), timer: time.AfterFunc(ttl, func() {
		h.backup.Lock()
		defer h.backup.Unlock()
		if h.pending != nil && h.pending.id == id {
			h.clearRestore()
		}
	})}
	x.JSON(200, gin.H{"id": id, "preview": preview})
}

func (h *Handlers) ConfirmRestore(x *gin.Context) {
	var request struct {
		ID      string
		Confirm bool
	}
	if x.ShouldBindJSON(&request) != nil || request.ID == "" {
		reject(x, 400, "请先上传备份")
		return
	}
	if !h.backup.TryLock() {
		reject(x, 409, "备份或恢复正在进行，请稍后重试")
		return
	}
	defer h.backup.Unlock()
	if h.pending == nil || h.pending.id != request.ID || time.Now().After(h.pending.expires) {
		reject(x, 409, "备份已过期，请重新上传")
		return
	}
	defer h.clearRestore()
	if !request.Confirm {
		x.JSON(200, true)
		return
	}
	_ = http.NewResponseController(x.Writer).SetWriteDeadline(time.Now().Add(30 * time.Minute))
	h.site.Lock()
	defer h.site.Unlock()
	safety, err := models.Restore(h.db, h.pending.dir)
	if err != nil {
		log.Printf("restore failed (safety copy %s): %v", safety, err)
		reject(x, 500, "恢复失败，请检查磁盘空间、目录权限和服务日志")
		return
	}
	x.JSON(200, gin.H{"safety": filepath.ToSlash(safety)})
}
