package api

import (
	"fmt"
	"net/http"

	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

type typeCount struct {
	Type  string `db:"type" json:"type"`
	Count int    `db:"count" json:"count"`
}

type dayCount struct {
	Day   string `db:"day" json:"day"`
	Count int    `db:"count" json:"count"`
}

type tagCount struct {
	Tag   string `db:"tag" json:"tag"`
	Count int    `db:"count" json:"count"`
}

func (s *Server) handleInsightsOverview(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)

	var total int
	_ = s.store.DB.Get(&total, `SELECT COUNT(*) FROM life_nodes WHERE user_id = $1 AND status <> 'archived'`, userID)

	byType := make([]typeCount, 0)
	_ = s.store.DB.Select(&byType, `
		SELECT type, COUNT(*) AS count FROM life_nodes
		WHERE user_id = $1 AND status <> 'archived'
		GROUP BY type ORDER BY count DESC
	`, userID)

	recent := make([]models.LifeNode, 0)
	_ = s.store.DB.Select(&recent, `
		SELECT id, user_id, type, domain, title, body, status, due_date, tags, attributes, created_at, updated_at
		FROM life_nodes WHERE user_id = $1 AND status <> 'archived'
		ORDER BY created_at DESC LIMIT 12
	`, userID)

	heatmap := make([]dayCount, 0)
	_ = s.store.DB.Select(&heatmap, `
		SELECT to_char(created_at, 'YYYY-MM-DD') AS day, COUNT(*) AS count
		FROM life_nodes
		WHERE user_id = $1 AND created_at >= now() - interval '70 days'
		GROUP BY day ORDER BY day ASC
	`, userID)

	topTags := make([]tagCount, 0)
	_ = s.store.DB.Select(&topTags, `
		SELECT tag, COUNT(*) AS count FROM (
			SELECT unnest(tags) AS tag FROM life_nodes
			WHERE user_id = $1 AND created_at >= now() - interval '30 days'
		) t
		WHERE tag <> '' AND tag <> '联系人'
		GROUP BY tag ORDER BY count DESC LIMIT 6
	`, userID)

	// Rhythm line: this-month count + dominant time-of-day bucket.
	var monthCount int
	_ = s.store.DB.Get(&monthCount, `
		SELECT COUNT(*) FROM life_nodes
		WHERE user_id = $1 AND to_char(created_at, 'YYYY-MM') = to_char(now(), 'YYYY-MM')
	`, userID)

	var dominantBucket string
	_ = s.store.DB.Get(&dominantBucket, `
		SELECT bucket FROM (
			SELECT CASE
				WHEN extract(hour from created_at) BETWEEN 5 AND 11 THEN '早上'
				WHEN extract(hour from created_at) BETWEEN 12 AND 17 THEN '下午'
				WHEN extract(hour from created_at) BETWEEN 18 AND 22 THEN '晚上'
				ELSE '深夜'
			END AS bucket, COUNT(*) AS c
			FROM life_nodes
			WHERE user_id = $1 AND created_at >= now() - interval '30 days'
			GROUP BY bucket ORDER BY c DESC LIMIT 1
		) x
	`, userID)

	rhythm := fmt.Sprintf("本月 %d 条", monthCount)
	if dominantBucket != "" {
		rhythm = fmt.Sprintf("本月 %d 条 · 多在%s", monthCount, dominantBucket)
	}

	return c.JSON(http.StatusOK, map[string]any{
		"total":    total,
		"by_type":  byType,
		"recent":   recent,
		"heatmap":  heatmap,
		"top_tags": topTags,
		"rhythm":   rhythm,
	})
}
