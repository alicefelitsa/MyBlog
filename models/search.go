package models

import (
	"context"
	"database/sql"
	"strings"
)

type SearchHit struct {
	ID                             int
	Title, Date, Category, Snippet string
}
type SearchCategory struct {
	ID, Count int
	Name      string
}
type SearchResult struct {
	Total, Page, Pages int
	Items              []SearchHit
	Categories         []SearchCategory
}

// Always match literal text, including SQL wildcard characters.
const searchFrom = ` from posts p left join terms cat on cat.kind='category' and cat.name=p.category
 where p.published=1 and (instr(lower(p.title),lower(?1))>0 or
 exists(select 1 from post_tags pt join terms t on pt.tag=t.id where pt.post=p.id and instr(lower(t.name),lower(?1))>0)
 or instr(lower(p.category),lower(?1))>0 or instr(lower(p.body),lower(?1))>0)`

func Search(ctx context.Context, db *sql.DB, query string, category, page int, quick bool) (SearchResult, error) {
	result := SearchResult{Items: []SearchHit{}, Categories: []SearchCategory{}}
	limit := 10
	if quick {
		limit = 5
		page = 1
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, "select coalesce(cat.id,0),p.category,count(*)"+searchFrom+" group by p.category order by cat.id desc", query)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var c SearchCategory
		if err = rows.Scan(&c.ID, &c.Name, &c.Count); err != nil {
			return result, err
		}
		result.Categories = append(result.Categories, c)
		if category == 0 || category == c.ID {
			result.Total += c.Count
		}
	}
	if err = rows.Err(); err != nil {
		return result, err
	}
	result.Pages = max(1, (result.Total+limit-1)/limit)
	result.Page = min(max(1, page), result.Pages)
	// A miss returns a few recent suggestions, never counted as matches.
	if result.Total == 0 {
		query = ""
		category = 0
		limit = 3
	}
	rows, err = tx.QueryContext(ctx, `select p.id,p.title,p.date,p.category,
 substr(p.body,max(1,instr(lower(p.body),lower(?1))-32),160)`+searchFrom+`
 and (?2=0 or cat.id=?2)
 order by case when instr(lower(p.title),lower(?1))>0 then 0
 when exists(select 1 from post_tags pt join terms t on pt.tag=t.id where pt.post=p.id and instr(lower(t.name),lower(?1))>0) then 1
 when instr(lower(p.category),lower(?1))>0 then 2 else 3 end, p.id desc
 limit ?3 offset ?4`, query, category, limit, (result.Page-1)*limit)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var hit SearchHit
		if err = rows.Scan(&hit.ID, &hit.Title, &hit.Date, &hit.Category, &hit.Snippet); err != nil {
			return result, err
		}
		hit.Snippet = strings.Join(strings.Fields(hit.Snippet), " ")
		result.Items = append(result.Items, hit)
	}
	return result, rows.Err()
}
