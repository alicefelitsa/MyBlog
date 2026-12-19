package models

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"fmt"
	"net/http"
	"os"
	"regexp"
	"sync"
)

const imageDir = "uploads/images"
const imageURL = "/api/images/"

var imageName = regexp.MustCompile("^" + imageDir + "/([0-9a-f]{64})[.](jpg|png|gif)$")

// Serialize file creation and post-commit cleanup for the same content.
var mediaMu sync.Mutex

func imagePaths(data []byte) (string, string, error) {
	ext := map[string]string{"image/jpeg": "jpg", "image/png": "png", "image/gif": "gif"}[http.DetectContentType(data)]
	if ext == "" {
		return "", "", Invalid
	}
	hash := fmt.Sprintf("%x", sha256.Sum256(data))
	return imageURL + hash, imageDir + "/" + hash + "." + ext, nil
}

// A retry may find a file written before an interrupted migration.
func writeImage(path string, data []byte) (bool, error) {
	if err := os.MkdirAll(imageDir, 0755); err != nil {
		return false, err
	}
	existing, err := os.ReadFile(path)
	if err == nil {
		if !bytes.Equal(existing, data) {
			return false, fmt.Errorf("image conflict: %s", path)
		}
		return false, nil
	}
	if !os.IsNotExist(err) {
		return false, err
	}
	f, err := os.CreateTemp(imageDir, ".upload-*")
	if err != nil {
		return false, err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return false, err
	}
	check, err := os.ReadFile(f.Name())
	if err != nil {
		return false, err
	}
	if !bytes.Equal(check, data) {
		return false, fmt.Errorf("image verification failed: %s", path)
	}
	if err = os.Rename(f.Name(), path); err != nil {
		return false, err
	}
	return true, nil
}

func migrateMedia(tx *sql.Tx) error {
	if _, err := tx.Exec("create table media_paths(url text primary key,path text not null unique)"); err != nil {
		return err
	}
	rows, err := tx.Query("select url,bytes from media order by rowid")
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var url string
		var data []byte
		if err = rows.Scan(&url, &data); err != nil {
			return err
		}
		expected, path, e := imagePaths(data)
		if e != nil || expected != url {
			return fmt.Errorf("invalid stored image: %s", url)
		}
		if _, err = writeImage(path, data); err != nil {
			return err
		}
		if _, err = tx.Exec("insert into media_paths(url,path) values(?,?)", url, path); err != nil {
			return err
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	_, err = tx.Exec("drop table media; alter table media_paths rename to media; pragma user_version=5")
	return err
}

func SaveMedia(db *sql.DB, data []byte) (string, error) {
	url, path, err := imagePaths(data)
	if err != nil {
		return "", err
	}
	mediaMu.Lock()
	defer mediaMu.Unlock()
	created, err := writeImage(path, data)
	if err != nil {
		return "", err
	}
	_, err = db.Exec("insert into media(url,path) values(?,?) on conflict(url) do nothing", url, path)
	if err != nil && created {
		os.Remove(path)
	}
	return url, err
}

func MediaPath(db Reader, url string) (string, error) {
	var path string
	if err := db.QueryRow("select path from media where url=?", url).Scan(&path); err != nil {
		return "", err
	}
	if !validMediaPath(url, path) {
		return "", Invalid
	}
	return path, nil
}

func validMediaPath(url, path string) bool {
	match := imageName.FindStringSubmatch(path)
	return match != nil && url == imageURL+match[1]
}

func deleteMedia(db *sql.DB, urls []string) error {
	mediaMu.Lock()
	defer mediaMu.Unlock()
	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var paths []string
	for _, url := range urls {
		path, err := MediaPath(tx, url)
		if err != nil {
			return err
		}
		var used bool
		if err = tx.QueryRow("select exists(select 1 from posts where cover=? or instr(body,?)>0) or exists(select 1 from settings where json_extract(data,'$.avatar')=?) or exists(select 1 from friends where logo=?)", url, url, url, url).Scan(&used); err != nil {
			return err
		}
		if used {
			return Used
		}
		if err = deleteRow(tx, "delete from media where url=?", url); err != nil {
			return err
		}
		paths = append(paths, path)
	}
	// A failed batch must never remove files referenced by rolled-back rows.
	if err = tx.Commit(); err != nil {
		return err
	}
	for _, path := range paths {
		if err = os.Remove(path); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	return nil
}
