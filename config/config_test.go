package config

import (
	"bytes"
	"crypto/rand"
	"golang.org/x/crypto/bcrypt"
	"os"
	"testing"
)

func TestPasswordReload(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile("config.json", []byte(`{"listen":"127.0.0.1:8080","database":"test.db","admin":"admin"}`), 0600); err != nil {
		t.Fatal(err)
	}
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	old := c.Key
	next := rand.Text()
	if err = c.ReplacePassword(next); err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(c.CredentialsPath)
	if err != nil || bytes.Contains(b, []byte(next)) {
		t.Fatal("unexpected credentials file")
	}
	restart, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(restart.Key, old) || !bytes.Equal(restart.Key, c.Key) || bcrypt.CompareHashAndPassword(restart.Hash, []byte(next)) != nil {
		t.Fatal("credential rotation failed")
	}
}
