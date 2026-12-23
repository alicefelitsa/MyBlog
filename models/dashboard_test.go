package models

import (
	"testing"
	"time"
)

func TestDashboardDayBoundary(t *testing.T) {
	db, err := Open(t.TempDir() + "/stats.db")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	now := today()
	midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, zone)
	for offset, hits := range []int{2, 5, 9} {
		date := midnight.AddDate(0, 0, -offset)
		day := date.Format(time.DateOnly)
		if offset > 0 {
			date = date.Add(24*time.Hour - time.Second)
		}
		for _, q := range []struct {
			sql  string
			args []any
		}{
			{"insert into traffic select ?,min(id),?,? from posts", []any{day, day, hits}},
			{"insert into likes select min(id),?,? from posts", []any{day, day}},
			{"insert into comments(post,created) values(-3,?)", []any{date.Unix()}},
		} {
			if _, err := db.Exec(q.sql, q.args...); err != nil {
				t.Fatal(err)
			}
		}
	}
	for offset, hits := range []int{2, 5} {
		s, err := Dashboard(db, 1, offset)
		if err != nil || s.PV != hits || s.Reads != hits || s.UV != 1 || s.Likes != 1 ||
			s.Comments != 1 || s.Pending != 3 || len(s.Top) != 1 || s.Top[0].Reads != hits ||
			len(s.Trend) != 1 || s.Trend[0].PV != hits {
			t.Fatalf("offset %d: %+v, %v", offset, s, err)
		}
	}
}
