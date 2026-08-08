package api

import (
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

type pushDeviceRequest struct {
	Token    string `json:"token"`
	Platform string `json:"platform"`
}

type pushDevice struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Platform  string    `db:"platform" json:"platform"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
	UpdatedAt time.Time `db:"updated_at" json:"updated_at"`
}

func (s *Server) handleRegisterPushDevice(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req pushDeviceRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	req.Token = strings.TrimSpace(req.Token)
	req.Platform = strings.ToLower(strings.TrimSpace(req.Platform))
	if req.Token == "" || utf8.RuneCountInString(req.Token) > 4096 {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid push device token")
	}
	if req.Platform == "" || utf8.RuneCountInString(req.Platform) > 32 {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid push platform")
	}

	var device pushDevice
	if err := s.store.DB.QueryRow(`
		INSERT INTO push_devices (user_id, token, platform)
		VALUES ($1, $2, $3)
		ON CONFLICT (token) DO UPDATE
		SET user_id = EXCLUDED.user_id,
		    platform = EXCLUDED.platform,
		    updated_at = now()
		RETURNING id, platform, created_at, updated_at
	`, userID, req.Token, req.Platform).Scan(&device.ID, &device.Platform, &device.CreatedAt, &device.UpdatedAt); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, device)
}

func (s *Server) handleDeletePushDevice(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req pushDeviceRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Token) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "token is required")
	}
	if _, err := s.store.DB.Exec(`DELETE FROM push_devices WHERE user_id = $1 AND token = $2`, userID, strings.TrimSpace(req.Token)); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.NoContent(http.StatusNoContent)
}
