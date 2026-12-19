package config

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"golang.org/x/crypto/bcrypt"
	"net"
	"os"
	"path/filepath"
)

type Config struct {
	CredentialsPath                                          string `json:"-"`
	Listen, Database, Admin, Name, Bio, About, Email, Github string
	Key, Hash                                                []byte
}

func Load() (c Config, err error) {
	b, err := os.ReadFile("config.json")
	if err != nil {
		return
	}
	if err = json.Unmarshal(b, &c); err != nil {
		return
	}
	if c.Admin == "" || c.Listen == "" || c.Database == "" {
		return c, fmt.Errorf("invalid config")
	}
	c.CredentialsPath = "credentials.json"
	var s credentials
	b, err = os.ReadFile(c.CredentialsPath)
	if os.IsNotExist(err) {
		s.Password = rand.Text()
		s.Secret = rand.Text() + rand.Text()
		b, _ = json.MarshalIndent(s, "", "  ")
		err = os.WriteFile(c.CredentialsPath, b, 0600)
		fmt.Println("管理员密码已生成，请查看 credentials.json")
	}
	if err != nil {
		return
	}
	if err = json.Unmarshal(b, &s); err != nil {
		return
	}
	if len(s.Secret) < 32 {
		return c, fmt.Errorf("invalid credentials")
	}
	c.Key = []byte(s.Secret)
	if s.PasswordHash != "" {
		c.Hash = []byte(s.PasswordHash)
		_, err = bcrypt.Cost(c.Hash)
		return
	}
	if !c.ValidPassword(s.Password) {
		return c, fmt.Errorf("invalid credentials")
	}
	c.Hash, err = bcrypt.GenerateFromPassword([]byte(s.Password), 12)
	return
}

type credentials struct {
	Password     string `json:",omitempty"`
	PasswordHash string `json:",omitempty"`
	Secret       string
}

func (c Config) MinPasswordBytes() int {
	minimum := 12
	if host, _, e := net.SplitHostPort(c.Listen); e == nil && net.ParseIP(host).IsLoopback() {
		minimum = 6
	}
	return minimum
}
func (c Config) ValidPassword(p string) bool {
	return len(p) >= c.MinPasswordBytes() && len(p) <= 72
}
func (c *Config) ReplacePassword(password string) error {
	if !c.ValidPassword(password) {
		return fmt.Errorf("invalid password length")
	}
	hash, e := bcrypt.GenerateFromPassword([]byte(password), 12)
	if e != nil {
		return e
	}
	secret := rand.Text() + rand.Text()
	b, e := json.MarshalIndent(credentials{PasswordHash: string(hash), Secret: secret}, "", "  ")
	if e != nil {
		return e
	}
	f, e := os.CreateTemp(filepath.Dir(c.CredentialsPath), ".credentials-*.tmp")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	if _, e = f.Write(b); e == nil {
		e = f.Sync()
	}
	if closeErr := f.Close(); e == nil {
		e = closeErr
	}
	if e != nil {
		return e
	}
	if e = os.Rename(f.Name(), c.CredentialsPath); e != nil {
		return e
	}
	c.Hash = hash
	c.Key = []byte(secret)
	return nil
}
