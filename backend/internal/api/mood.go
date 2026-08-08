package api

import (
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

type moodEntry struct {
	ID         uuid.UUID `db:"id" json:"id"`
	Mood       string    `db:"mood" json:"mood"`
	OccurredAt time.Time `db:"occurred_at" json:"occurred_at"`
}

type createMoodRequest struct {
	Mood string `json:"mood"`
}

func (s *Server) handleCreateMood(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req createMoodRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	req.Mood = strings.TrimSpace(req.Mood)
	if req.Mood == "" || utf8.RuneCountInString(req.Mood) > 32 {
		return echo.NewHTTPError(http.StatusBadRequest, "mood must be between 1 and 32 characters")
	}

	var entry moodEntry
	if err := s.store.DB.QueryRow(`
		INSERT INTO mood_entries (user_id, mood)
		VALUES ($1, $2)
		RETURNING id, mood, occurred_at
	`, userID, req.Mood).Scan(&entry.ID, &entry.Mood, &entry.OccurredAt); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, entry)
}

func (s *Server) handleListMoods(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	limit := 30
	if raw := strings.TrimSpace(c.QueryParam("limit")); raw != "" {
		if parsed, err := strconv.Atoi(raw); err == nil {
			switch {
			case parsed < 1:
				limit = 1
			case parsed > 90:
				limit = 90
			default:
				limit = parsed
			}
		}
	}

	entries := make([]moodEntry, 0)
	if err := s.store.DB.Select(&entries, `
		SELECT id, mood, occurred_at
		FROM mood_entries
		WHERE user_id = $1
		ORDER BY occurred_at DESC
		LIMIT $2
	`, userID, limit); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, entries)
}
