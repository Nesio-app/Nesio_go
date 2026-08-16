package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

// ─────────────────────────── Fitness ───────────────────────────

type workout struct {
	ID          uuid.UUID `db:"id" json:"id"`
	Name        string    `db:"name" json:"name"`
	WorkoutDate string    `db:"workout_date" json:"workout_date"`
	DurationMin int       `db:"duration_min" json:"duration_min"`
	Notes       *string   `db:"notes" json:"notes,omitempty"`
	CreatedAt   time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleListWorkouts(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]workout, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, name, to_char(workout_date, 'YYYY-MM-DD') AS workout_date, duration_min, notes, created_at
		FROM workouts WHERE user_id = $1 ORDER BY workout_date DESC, created_at DESC LIMIT 200
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateWorkout(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req struct {
		Name        string `json:"name"`
		WorkoutDate string `json:"workout_date"`
		DurationMin int    `json:"duration_min"`
		Notes       string `json:"notes"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	day := time.Now().UTC().Format("2006-01-02")
	if strings.TrimSpace(req.WorkoutDate) != "" {
		day = req.WorkoutDate
	}
	var notes *string
	if strings.TrimSpace(req.Notes) != "" {
		notes = &req.Notes
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO workouts (user_id, name, workout_date, duration_min, notes)
		VALUES ($1, $2, $3::date, $4, $5) RETURNING id
	`, userID, req.Name, day, req.DurationMin, notes).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleDeleteWorkout(c echo.Context) error {
	return s.deleteOwned(c, "workouts")
}

// ─────────────────────────── Music ───────────────────────────

type musicTrack struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Title     string    `db:"title" json:"title"`
	Artist    *string   `db:"artist" json:"artist,omitempty"`
	Playlist  string    `db:"playlist" json:"playlist"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleListMusic(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]musicTrack, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, title, artist, playlist, created_at
		FROM music_tracks WHERE user_id = $1 ORDER BY playlist, created_at DESC LIMIT 500
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateMusic(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req struct {
		Title    string `json:"title"`
		Artist   string `json:"artist"`
		Playlist string `json:"playlist"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Title) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "title is required")
	}
	if strings.TrimSpace(req.Playlist) == "" {
		req.Playlist = "我喜欢的"
	}
	var artist *string
	if strings.TrimSpace(req.Artist) != "" {
		artist = &req.Artist
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO music_tracks (user_id, title, artist, playlist) VALUES ($1, $2, $3, $4) RETURNING id
	`, userID, req.Title, artist, req.Playlist).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleDeleteMusic(c echo.Context) error {
	return s.deleteOwned(c, "music_tracks")
}

// ─────────────────────────── Dictionary ───────────────────────────

type dictWord struct {
	ID         uuid.UUID `db:"id" json:"id"`
	Word       string    `db:"word" json:"word"`
	Reading    *string   `db:"reading" json:"reading,omitempty"`
	Definition *string   `db:"definition" json:"definition,omitempty"`
	CreatedAt  time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleListDictWords(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]dictWord, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, word, reading, definition, created_at
		FROM dict_words WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateDictWord(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req struct {
		Word       string `json:"word"`
		Reading    string `json:"reading"`
		Definition string `json:"definition"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Word) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "word is required")
	}
	var reading, def *string
	if strings.TrimSpace(req.Reading) != "" {
		reading = &req.Reading
	}
	if strings.TrimSpace(req.Definition) != "" {
		def = &req.Definition
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO dict_words (user_id, word, reading, definition) VALUES ($1, $2, $3, $4) RETURNING id
	`, userID, req.Word, reading, def).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleDeleteDictWord(c echo.Context) error {
	return s.deleteOwned(c, "dict_words")
}

// ─────────────────────────── Reading list ───────────────────────────

type readingItem struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Title     string    `db:"title" json:"title"`
	URL       *string   `db:"url" json:"url,omitempty"`
	Status    string    `db:"status" json:"status"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleListReading(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]readingItem, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, title, url, status, created_at
		FROM reading_items WHERE user_id = $1 ORDER BY created_at DESC LIMIT 300
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateReading(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req struct {
		Title string `json:"title"`
		URL   string `json:"url"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Title) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "title is required")
	}
	var url *string
	if strings.TrimSpace(req.URL) != "" {
		url = &req.URL
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO reading_items (user_id, title, url) VALUES ($1, $2, $3) RETURNING id
	`, userID, req.Title, url).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleToggleReading(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	var status string
	err = s.store.DB.QueryRow(`
		UPDATE reading_items SET status = CASE WHEN status = 'read' THEN 'unread' ELSE 'read' END
		WHERE id = $1 AND user_id = $2 RETURNING status
	`, id, userID).Scan(&status)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "item not found")
	}
	return c.JSON(http.StatusOK, map[string]any{"id": id, "status": status})
}

func (s *Server) handleDeleteReading(c echo.Context) error {
	return s.deleteOwned(c, "reading_items")
}

// ─────────────────────────── Chores ───────────────────────────

type chore struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Title     string    `db:"title" json:"title"`
	Assignee  *string   `db:"assignee" json:"assignee,omitempty"`
	DueDate   *string   `db:"due_date" json:"due_date,omitempty"`
	State     string    `db:"state" json:"state"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleListChores(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]chore, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, title, assignee, to_char(due_date, 'YYYY-MM-DD') AS due_date, state, created_at
		FROM chores WHERE user_id = $1 ORDER BY (state = 'done'), created_at DESC LIMIT 300
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateChore(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req struct {
		Title    string `json:"title"`
		Assignee string `json:"assignee"`
		DueDate  string `json:"due_date"`
	}
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Title) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "title is required")
	}
	var assignee, due *string
	if strings.TrimSpace(req.Assignee) != "" {
		assignee = &req.Assignee
	}
	if strings.TrimSpace(req.DueDate) != "" {
		due = &req.DueDate
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO chores (user_id, title, assignee, due_date) VALUES ($1, $2, $3, $4::date) RETURNING id
	`, userID, req.Title, assignee, due).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleToggleChore(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	var state string
	err = s.store.DB.QueryRow(`
		UPDATE chores SET state = CASE WHEN state = 'done' THEN 'todo' ELSE 'done' END
		WHERE id = $1 AND user_id = $2 RETURNING state
	`, id, userID).Scan(&state)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "chore not found")
	}
	return c.JSON(http.StatusOK, map[string]any{"id": id, "state": state})
}

func (s *Server) handleDeleteChore(c echo.Context) error {
	return s.deleteOwned(c, "chores")
}

// ─────────────────────────── Timeline (足迹) ───────────────────────────

type timelineItem struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Type      string    `db:"type" json:"type"`
	Title     string    `db:"title" json:"title"`
	Day       string    `db:"day" json:"day"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

func (s *Server) handleTimeline(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]timelineItem, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, type, title, to_char(created_at, 'YYYY-MM-DD') AS day, created_at
		FROM life_nodes WHERE user_id = $1 AND status <> 'archived'
		ORDER BY created_at DESC LIMIT 120
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

// deleteOwned is a small helper for user-scoped hard deletes by :id.
func (s *Server) deleteOwned(c echo.Context, table string) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	// table is a fixed internal literal from route registration, never user input.
	if _, err := s.store.DB.Exec("DELETE FROM "+table+" WHERE id = $1 AND user_id = $2", id, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.NoContent(http.StatusNoContent)
}
