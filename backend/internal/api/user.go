package api

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Nesio-app/Nesio_go/internal/auth"
	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

func (s *Server) handleGetMe(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var user models.User
	err := s.store.DB.Get(&user, "SELECT id, email, display_name, timezone, locale, onboarded_at, created_at FROM users WHERE id = $1", userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "user not found")
	}
	return c.JSON(http.StatusOK, user)
}

type UpdateMeRequest struct {
	DisplayName         *string `json:"display_name,omitempty"`
	Timezone            *string `json:"timezone,omitempty"`
	Locale              *string `json:"locale,omitempty"`
	OnboardingCompleted *bool   `json:"onboarding_completed,omitempty"`
}

func (s *Server) handleUpdateMe(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req UpdateMeRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if err := validateProfileUpdate(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}

	query := "UPDATE users SET"
	args := []any{}
	idx := 1
	hasUpdate := false
	if req.DisplayName != nil {
		query += fmt.Sprintf(" display_name = $%d", idx)
		args = append(args, *req.DisplayName)
		idx++
		hasUpdate = true
	}
	if req.Timezone != nil {
		if hasUpdate {
			query += ","
		}
		query += fmt.Sprintf(" timezone = $%d", idx)
		args = append(args, *req.Timezone)
		idx++
		hasUpdate = true
	}
	if req.Locale != nil {
		if hasUpdate {
			query += ","
		}
		query += fmt.Sprintf(" locale = $%d", idx)
		args = append(args, *req.Locale)
		idx++
		hasUpdate = true
	}
	if req.OnboardingCompleted != nil {
		if !*req.OnboardingCompleted {
			return echo.NewHTTPError(http.StatusBadRequest, "onboarding_completed can only be set to true")
		}
		if hasUpdate {
			query += ","
		}
		query += " onboarded_at = COALESCE(onboarded_at, now())"
		hasUpdate = true
	}
	if !hasUpdate {
		return s.handleGetMe(c)
	}
	query += fmt.Sprintf(" WHERE id = $%d", idx)
	args = append(args, userID)

	_, err := s.store.DB.Exec(query, args...)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	return s.handleGetMe(c)
}

func validateProfileUpdate(req *UpdateMeRequest) error {
	if req.DisplayName != nil {
		displayName := strings.TrimSpace(*req.DisplayName)
		if len([]rune(displayName)) > 80 {
			return fmt.Errorf("display_name must be at most 80 characters")
		}
		req.DisplayName = &displayName
	}
	if req.Timezone != nil {
		timezone := strings.TrimSpace(*req.Timezone)
		if timezone == "" {
			return fmt.Errorf("timezone is required")
		}
		if _, err := time.LoadLocation(timezone); err != nil {
			return fmt.Errorf("invalid timezone")
		}
		req.Timezone = &timezone
	}
	if req.Locale != nil {
		locale := strings.ToLower(strings.TrimSpace(*req.Locale))
		if locale != "zh" && locale != "en" {
			return fmt.Errorf("locale must be zh or en")
		}
		req.Locale = &locale
	}
	return nil
}

type deleteMeRequest struct {
	Password string `json:"password"`
}

func (s *Server) handleDeleteMe(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	email := c.Get("email").(string)
	var req deleteMeRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Password) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "password is required")
	}

	authenticatedID, err := auth.AuthenticateUser(s.store.DB, email, req.Password)
	if err != nil || authenticatedID != userID {
		return echo.NewHTTPError(http.StatusUnauthorized, "invalid password")
	}

	tx, err := s.store.DB.Beginx()
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM energy_readings WHERE user_id = $1`, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	if _, err := tx.Exec(`DELETE FROM users WHERE id = $1`, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	if err := tx.Commit(); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	return c.NoContent(http.StatusNoContent)
}
