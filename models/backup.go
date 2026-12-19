package models

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"database/sql"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// WriteBackup keeps the image index and its files stable until the ZIP is complete.
// VACUUM INTO includes committed WAL changes without copying the live database file.
func WriteBackup(ctx context.Context, db *sql.DB, dir string, out io.Writer) error {
	mediaMu.Lock()
	defer mediaMu.Unlock()
	snapshot := filepath.Join(dir, "blog.db")
	if _, err := db.ExecContext(ctx, "VACUUM INTO ?", snapshot); err != nil {
		return err
	}
	defer os.Remove(snapshot)

	// Release the site's single database connection before copying image data.
	rows, err := db.QueryContext(ctx, "select url,path from media order by rowid")
	if err != nil {
		return err
	}
	defer rows.Close()
	var images []string
	for rows.Next() {
		var url, path string
		if err := rows.Scan(&url, &path); err != nil {
			return err
		}
		if !validMediaPath(url, path) {
			return Invalid
		}
		images = append(images, path)
	}
	if err := rows.Err(); err != nil {
		return err
	}

	z := zip.NewWriter(out)
	if err := addBackupFile(z, snapshot, "blog.db"); err != nil {
		return err
	}
	if _, err := z.Create(imageDir + "/"); err != nil {
		return err
	}
	for _, path := range images {
		if err := ctx.Err(); err != nil {
			return err
		}
		if err := addBackupFile(z, path, path); err != nil {
			return err
		}
	}
	return z.Close()
}

func addBackupFile(z *zip.Writer, path, name string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return err
	}
	header, err := zip.FileInfoHeader(info)
	if err != nil {
		return err
	}
	header.Name = name
	if name == "blog.db" {
		header.Method = zip.Deflate
	}
	w, err := z.CreateHeader(header)
	if err != nil {
		return err
	}
	if name == "blog.db" {
		_, err = io.Copy(w, f)
		return err
	}
	digest := sha256.New()
	if _, err = io.Copy(io.MultiWriter(w, digest), f); err != nil {
		return err
	}
	if fmt.Sprintf("%x", digest.Sum(nil)) != strings.TrimSuffix(filepath.Base(name), filepath.Ext(name)) {
		return fmt.Errorf("image checksum mismatch: %s", name)
	}
	return nil
}
