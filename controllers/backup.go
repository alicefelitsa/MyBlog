package controllers

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"folio/models"
	"github.com/gin-gonic/gin"
)

func (h *Handlers) Backup(x *gin.Context) {
	x.Header("Cache-Control", "no-store")
	if !h.backup.TryLock() {
		reject(x, 409, "正在生成备份，请稍后再试")
		return
	}
	defer h.backup.Unlock()
	// Large downloads can exceed the normal API write timeout.
	_ = http.NewResponseController(x.Writer).SetWriteDeadline(time.Now().Add(30 * time.Minute))
	dir, err := os.MkdirTemp("", "blog-backup-*")
	if err != nil {
		reject(x, 500, "无法创建备份目录，请检查磁盘空间和权限")
		return
	}
	defer os.RemoveAll(dir)
	path := filepath.Join(dir, "backup.zip")
	f, err := os.Create(path)
	if err == nil {
		err = models.WriteBackup(x.Request.Context(), h.db, dir, f)
		if closeErr := f.Close(); err == nil {
			err = closeErr
		}
	}
	if err != nil {
		log.Printf("backup failed: %v", err)
		reject(x, 500, "备份失败，请检查图片是否完整及磁盘空间是否充足")
		return
	}
	x.Header("Content-Type", "application/zip")
	x.FileAttachment(path, "blog-backup-"+time.Now().Format("20060102-150405")+".zip")
}
