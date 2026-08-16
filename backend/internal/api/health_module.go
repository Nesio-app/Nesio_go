package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

type healthReading struct {
	ID         uuid.UUID `db:"id" json:"id"`
	PersonKey  string    `db:"person_key" json:"person_key"`
	Name       string    `db:"name" json:"name"`
	Value      float64   `db:"value" json:"value"`
	Unit       string    `db:"unit" json:"unit"`
	Low        *float64  `db:"low" json:"low,omitempty"`
	High       *float64  `db:"high" json:"high,omitempty"`
	Flag       *string   `db:"flag" json:"flag,omitempty"`
	MeasuredAt string    `db:"measured_at" json:"measured_at"`
	CreatedAt  time.Time `db:"created_at" json:"created_at"`
}

type createHealthReadingRequest struct {
	PersonKey  string   `json:"person_key"`
	Name       string   `json:"name"`
	Value      float64  `json:"value"`
	Unit       string   `json:"unit"`
	Low        *float64 `json:"low"`
	High       *float64 `json:"high"`
	MeasuredAt string   `json:"measured_at"`
}

func computeFlag(value float64, low, high *float64) *string {
	var flag string
	switch {
	case low != nil && value < *low:
		flag = "low"
	case high != nil && value > *high:
		flag = "high"
	case low != nil || high != nil:
		flag = "normal"
	default:
		return nil
	}
	return &flag
}

func (s *Server) handleListHealthReadings(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	name := strings.TrimSpace(c.QueryParam("name"))
	rows := make([]healthReading, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, person_key, name, value, unit, low, high, flag,
		       to_char(measured_at, 'YYYY-MM-DD') AS measured_at, created_at
		FROM health_readings
		WHERE user_id = $1 AND ($2 = '' OR name = $2)
		ORDER BY measured_at DESC, created_at DESC LIMIT 500
	`, userID, name)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

func (s *Server) handleCreateHealthReading(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req createHealthReadingRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	if req.PersonKey == "" {
		req.PersonKey = "self"
	}
	measured := time.Now().UTC().Format("2006-01-02")
	if strings.TrimSpace(req.MeasuredAt) != "" {
		measured = req.MeasuredAt
	}
	flag := computeFlag(req.Value, req.Low, req.High)
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO health_readings (user_id, person_key, name, value, unit, low, high, flag, measured_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::date) RETURNING id
	`, userID, req.PersonKey, req.Name, req.Value, req.Unit, req.Low, req.High, flag, measured).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id, "flag": flag})
}

func (s *Server) handleHealthSeries(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	name := strings.TrimSpace(c.QueryParam("name"))
	if name == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	rows := make([]healthReading, 0)
	err := s.store.DB.Select(&rows, `
		SELECT id, person_key, name, value, unit, low, high, flag,
		       to_char(measured_at, 'YYYY-MM-DD') AS measured_at, created_at
		FROM health_readings
		WHERE user_id = $1 AND name = $2
		ORDER BY measured_at ASC, created_at ASC LIMIT 365
	`, userID, name)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}

type healthMetricSummary struct {
	Name       string   `db:"name" json:"name"`
	Unit       string   `db:"unit" json:"unit"`
	Latest     float64  `db:"latest" json:"latest"`
	LatestDate string   `db:"latest_date" json:"latest_date"`
	Flag       *string  `db:"flag" json:"flag,omitempty"`
	Count      int      `db:"count" json:"count"`
}

func (s *Server) handleHealthOverview(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	metrics := make([]healthMetricSummary, 0)
	// Latest reading per metric name, with total count.
	err := s.store.DB.Select(&metrics, `
		SELECT DISTINCT ON (name)
			name, unit, value AS latest,
			to_char(measured_at, 'YYYY-MM-DD') AS latest_date, flag,
			(SELECT COUNT(*) FROM health_readings h2 WHERE h2.user_id = $1 AND h2.name = h1.name) AS count
		FROM health_readings h1
		WHERE user_id = $1
		ORDER BY name, measured_at DESC, created_at DESC
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	var medCount int
	_ = s.store.DB.Get(&medCount, `SELECT COUNT(*) FROM medications WHERE user_id = $1`, userID)

	return c.JSON(http.StatusOK, map[string]any{
		"metrics":     metrics,
		"medications": medCount,
	})
}

func medLogDay(c echo.Context) string {
	day := strings.TrimSpace(c.QueryParam("day"))
	if day == "" {
		day = time.Now().UTC().Format("2006-01-02")
	}
	return day
}

type medCheckinRequest struct {
	Name string `json:"name"`
	Day  string `json:"day"`
}

// handleListMedLog returns the medication names checked-in for a given day.
func (s *Server) handleListMedLog(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	day := medLogDay(c)
	names := make([]string, 0)
	err := s.store.DB.Select(&names, `
		SELECT med_name FROM med_log WHERE user_id = $1 AND day = $2::date ORDER BY med_name
	`, userID, day)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{"day": day, "taken": names})
}

func (s *Server) handleMedCheckin(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req medCheckinRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	day := req.Day
	if strings.TrimSpace(day) == "" {
		day = time.Now().UTC().Format("2006-01-02")
	}
	_, err := s.store.DB.Exec(`
		INSERT INTO med_log (user_id, day, med_name) VALUES ($1, $2::date, $3)
		ON CONFLICT (user_id, day, med_name) DO NOTHING
	`, userID, day, req.Name)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{"day": day, "name": req.Name, "taken": true})
}

func (s *Server) handleMedUncheck(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req medCheckinRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	day := req.Day
	if strings.TrimSpace(day) == "" {
		day = time.Now().UTC().Format("2006-01-02")
	}
	_, err := s.store.DB.Exec(`
		DELETE FROM med_log WHERE user_id = $1 AND day = $2::date AND med_name = $3
	`, userID, day, req.Name)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{"day": day, "name": req.Name, "taken": false})
}
