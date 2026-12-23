package models

import (
	"archive/zip"
	"context"
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
)

type RestorePreview struct {
	Posts    int
	Comments int
	Images   int
}

// Only extract the two kinds of entries produced by WriteBackup.
func unpackBackup(file string, dir string) (map[string]string, error) {
	z, err := zip.OpenReader(file)
	if err != nil {
		return nil, err
	}
	defer z.Close()
	if len(z.File) > 100002 {
		return nil, Invalid
	}
	if err = os.MkdirAll(filepath.Join(dir, imageDir), 0700); err != nil {
		return nil, err
	}
	images := make(map[string]string)
	seen := map[string]bool{}
	var total uint64
	for _, entry := range z.File {
		name := entry.Name
		if seen[name] {
			return nil, Invalid
		}
		seen[name] = true
		if name == imageDir+"/" && entry.FileInfo().IsDir() {
			continue
		}
		if !entry.Mode().IsRegular() {
			return nil, Invalid
		}
		limit := uint64(8 << 20)
		if name == "blog.db" {
			limit = 1 << 30
		} else if !imageName.MatchString(name) {
			return nil, Invalid
		}
		if entry.UncompressedSize64 == 0 || entry.UncompressedSize64 > limit {
			return nil, Invalid
		}
		total += entry.UncompressedSize64
		if total > 4<<30 {
			return nil, Invalid
		}
		if err = extractEntry(entry, dir, images); err != nil {
			return nil, err
		}
	}
	if !seen["blog.db"] {
		return nil, Invalid
	}
	return images, nil
}

func extractEntry(entry *zip.File, dir string, images map[string]string) error {
	r, err := entry.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	path := filepath.Join(dir, entry.Name)
	if entry.Name == "blog.db" {
		f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
		if err != nil {
			return err
		}
		_, err = io.Copy(f, r)
		if closeErr := f.Close(); err == nil {
			err = closeErr
		}
		return err
	}
	data, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	url, expected, err := imagePaths(data)
	if err != nil || entry.Name != expected {
		return Invalid
	}
	images[url] = expected
	return os.WriteFile(path, data, 0600)
}

func schema(ctx context.Context, db *sql.DB) (string, error) {
	var result string
	err := db.QueryRowContext(ctx, "select group_concat(sql, char(0)) from (select sql from sqlite_schema where sql is not null order by type,name)").Scan(&result)
	return result, err
}

func CheckRestore(ctx context.Context, db *sql.DB, file, dir string) (RestorePreview, error) {
	var preview RestorePreview
	images, err := unpackBackup(file, dir)
	if err != nil {
		return preview, err
	}
	src, err := sql.Open("sqlite", "file:"+filepath.ToSlash(filepath.Join(dir, "blog.db"))+"?mode=ro&immutable=1&_pragma=trusted_schema(OFF)")
	if err != nil {
		return preview, err
	}
	defer src.Close()
	src.SetMaxOpenConns(1)
	var version int
	// Version 6 only changes preset cover values. The table schema is unchanged.
	if err = src.QueryRowContext(ctx, "pragma user_version").Scan(&version); err != nil || (version != 5 && version != 6) {
		return preview, Invalid
	}
	want, err := schema(ctx, db)
	if err != nil {
		return preview, err
	}
	got, err := schema(ctx, src)
	if err != nil || got != want {
		return preview, Invalid
	}
	var integrity string
	if err = src.QueryRowContext(ctx, "pragma integrity_check(1)").Scan(&integrity); err != nil || integrity != "ok" {
		return preview, Invalid
	}
	if err = src.QueryRowContext(ctx, "select (select count(*) from posts),(select count(*) from comments),(select count(*) from media)").Scan(&preview.Posts, &preview.Comments, &preview.Images); err != nil || preview.Images != len(images) {
		return preview, Invalid
	}
	rows, err := src.QueryContext(ctx, "select url,path from media")
	if err != nil {
		return preview, err
	}
	defer rows.Close()
	for rows.Next() {
		var url, path string
		if err = rows.Scan(&url, &path); err != nil || !validMediaPath(url, path) || images[url] != path {
			return preview, Invalid
		}
		delete(images, url)
	}
	if len(images) != 0 {
		return preview, Invalid
	}
	return preview, rows.Err()
}

// Keep the live connection and schema. Copy only known tables in one transaction.
func Restore(db *sql.DB, dir string) (string, error) {
	mediaMu.Lock()
	defer mediaMu.Unlock()
	safety, err := os.MkdirTemp("backups", "before-restore-"+time.Now().Format("20060102-150405")+"-")
	if err != nil {
		return "", err
	}
	if err = os.MkdirAll(filepath.Join(safety, "uploads"), 0700); err != nil {
		return "", err
	}
	if _, err = db.Exec("VACUUM INTO ?", filepath.Join(safety, "blog.db")); err != nil {
		return "", err
	}
	ctx := context.Background()
	conn, err := db.Conn(ctx)
	if err != nil {
		return safety, err
	}
	defer conn.Close()
	if _, err = conn.ExecContext(ctx, "ATTACH DATABASE ? AS incoming", filepath.Join(dir, "blog.db")); err != nil {
		return safety, err
	}
	defer conn.ExecContext(ctx, "DETACH DATABASE incoming")
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return safety, err
	}
	defer tx.Rollback()
	// Delete posts first because its triggers also delete comments, likes and tags.
	for _, table := range []string{"posts", "terms", "post_tags", "settings", "traffic", "likes", "comments", "friends", "social", "media", "sqlite_sequence"} {
		if _, err = tx.Exec("delete from main." + table + "; insert into main." + table + " select * from incoming." + table); err != nil {
			return safety, err
		}
	}
	if err = os.MkdirAll(imageDir, 0755); err != nil {
		return safety, err
	}
	old := filepath.Join(safety, imageDir)
	next := filepath.Join(dir, imageDir)
	if err = os.Rename(imageDir, old); err != nil {
		return safety, err
	}
	if err = os.Rename(next, imageDir); err == nil {
		err = tx.Commit()
		if err == nil {
			return safety, nil
		}
		if undo := os.Rename(imageDir, next); undo != nil {
			return safety, fmt.Errorf("rollback new images: %w", undo)
		}
	}
	if undo := os.Rename(old, imageDir); undo != nil {
		return safety, fmt.Errorf("rollback old images: %w", undo)
	}
	return safety, err
}
