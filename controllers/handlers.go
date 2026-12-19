package controllers

import (
	"database/sql"
	"sync"

	"folio/config"
)

type Handlers struct {
	db                      *sql.DB
	config                  config.Config
	auth                    sync.RWMutex
	backup                  sync.Mutex
	site                    sync.RWMutex
	pending                 *pendingRestore
	loginSlots, uploadSlots chan struct{}
}

func New(db *sql.DB, cfg config.Config) *Handlers {
	return &Handlers{db: db, config: cfg, loginSlots: make(chan struct{}, 2), uploadSlots: make(chan struct{}, 2)}
}
