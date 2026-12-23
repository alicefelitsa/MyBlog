package models

import (
	"database/sql"
	"math/rand/v2"
	"slices"
)

var illustrations = []string{"beacon", "orbit", "forms", "metro", "cafe", "pond", "film", "balloon"}

func presetCover(name string) bool {
	return name == "mountain" || name == "code" || name == "flower" || slices.Contains(illustrations, name)
}

// Deal one shuffled set at a time in public listing order. Never replace
// drafts, uploaded images or an illustration already chosen by the author.
func redistributeCovers(tx *sql.Tx) error {
	rows, err := tx.Query("select id from posts where published=1 and cover in ('mountain','code','flower') order by date desc,id desc")
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []int
	for rows.Next() {
		var id int
		if err := rows.Scan(&id); err != nil {
			return err
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	deck := slices.Clone(illustrations)
	last := ""
	for i, id := range ids {
		j := i % len(deck)
		if j == 0 {
			rand.Shuffle(len(deck), func(a, b int) { deck[a], deck[b] = deck[b], deck[a] })
			if deck[0] == last {
				deck[0], deck[1] = deck[1], deck[0]
			}
		}
		if _, err := tx.Exec("update posts set cover=? where id=?", deck[j], id); err != nil {
			return err
		}
		last = deck[j]
	}
	return nil
}
