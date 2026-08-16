package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

type finAccount struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Name      string    `db:"name" json:"name"`
	Type      string    `db:"type" json:"type"`
	Currency  string    `db:"currency" json:"currency"`
	Balance   float64   `db:"balance" json:"balance"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

type finTransaction struct {
	ID         uuid.UUID  `db:"id" json:"id"`
	AccountID  *uuid.UUID `db:"account_id" json:"account_id,omitempty"`
	OccurredOn string     `db:"occurred_on" json:"occurred_on"`
	Name       string     `db:"name" json:"name"`
	Amount     float64    `db:"amount" json:"amount"`
	Currency   string     `db:"currency" json:"currency"`
	Category   string     `db:"category" json:"category"`
	Kind       string     `db:"kind" json:"kind"`
	Note       *string    `db:"note" json:"note,omitempty"`
	CreatedAt  time.Time  `db:"created_at" json:"created_at"`
}

type createFinAccountRequest struct {
	Name     string   `json:"name"`
	Type     string   `json:"type"`
	Currency string   `json:"currency"`
	Balance  *float64 `json:"balance"`
}

type createFinTxRequest struct {
	AccountID  *uuid.UUID `json:"account_id"`
	OccurredOn string     `json:"occurred_on"`
	Name       string     `json:"name"`
	Amount     float64    `json:"amount"`
	Currency   string     `json:"currency"`
	Category   string     `json:"category"`
	Kind       string     `json:"kind"`
	Note       string     `json:"note"`
}

func (s *Server) handleListFinAccounts(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	accounts := make([]finAccount, 0)
	err := s.store.DB.Select(&accounts, `
		SELECT id, name, type, currency, balance, created_at
		FROM fin_accounts WHERE user_id = $1 ORDER BY created_at ASC
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, accounts)
}

func (s *Server) handleCreateFinAccount(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req createFinAccountRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	if req.Type == "" {
		req.Type = "depository"
	}
	if req.Currency == "" {
		req.Currency = "CNY"
	}
	balance := 0.0
	if req.Balance != nil {
		balance = *req.Balance
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO fin_accounts (user_id, name, type, currency, balance)
		VALUES ($1, $2, $3, $4, $5) RETURNING id
	`, userID, req.Name, req.Type, req.Currency, balance).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleDeleteFinAccount(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	if _, err := s.store.DB.Exec(`DELETE FROM fin_accounts WHERE id = $1 AND user_id = $2`, id, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.NoContent(http.StatusNoContent)
}

func (s *Server) handleListFinTransactions(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	month := strings.TrimSpace(c.QueryParam("month")) // YYYY-MM
	txs := make([]finTransaction, 0)
	err := s.store.DB.Select(&txs, `
		SELECT id, account_id, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on,
		       name, amount, currency, category, kind, note, created_at
		FROM fin_transactions
		WHERE user_id = $1
		  AND ($2 = '' OR to_char(occurred_on, 'YYYY-MM') = $2)
		ORDER BY occurred_on DESC, created_at DESC
		LIMIT 500
	`, userID, month)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, txs)
}

func (s *Server) handleCreateFinTransaction(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req createFinTxRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	if req.Currency == "" {
		req.Currency = "CNY"
	}
	if req.Category == "" {
		req.Category = "uncategorized"
	}
	if req.Kind == "" {
		req.Kind = "expense"
	}
	occurred := time.Now().UTC().Format("2006-01-02")
	if strings.TrimSpace(req.OccurredOn) != "" {
		occurred = req.OccurredOn
	}
	var note *string
	if strings.TrimSpace(req.Note) != "" {
		note = &req.Note
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO fin_transactions (user_id, account_id, occurred_on, name, amount, currency, category, kind, note)
		VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9) RETURNING id
	`, userID, req.AccountID, occurred, req.Name, req.Amount, req.Currency, req.Category, req.Kind, note).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleDeleteFinTransaction(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	if _, err := s.store.DB.Exec(`DELETE FROM fin_transactions WHERE id = $1 AND user_id = $2`, id, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.NoContent(http.StatusNoContent)
}

type finCategoryTotal struct {
	Category string  `db:"category" json:"category"`
	Total    float64 `db:"total" json:"total"`
}

func (s *Server) handleFinSummary(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	month := strings.TrimSpace(c.QueryParam("month"))
	if month == "" {
		month = time.Now().UTC().Format("2006-01")
	}

	// Convention: amount positive = expense/outflow, negative = income/inflow.
	var summary struct {
		Income  float64 `db:"income"`
		Expense float64 `db:"expense"`
		Count   int     `db:"count"`
	}
	err := s.store.DB.Get(&summary, `
		SELECT
			COALESCE(SUM(CASE WHEN kind = 'income' OR amount < 0 THEN ABS(amount) ELSE 0 END), 0) AS income,
			COALESCE(SUM(CASE WHEN kind <> 'income' AND amount > 0 THEN amount ELSE 0 END), 0) AS expense,
			COUNT(*) AS count
		FROM fin_transactions
		WHERE user_id = $1 AND to_char(occurred_on, 'YYYY-MM') = $2
	`, userID, month)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	byCategory := make([]finCategoryTotal, 0)
	err = s.store.DB.Select(&byCategory, `
		SELECT category, COALESCE(SUM(amount), 0) AS total
		FROM fin_transactions
		WHERE user_id = $1 AND to_char(occurred_on, 'YYYY-MM') = $2
		  AND kind <> 'income' AND amount > 0
		GROUP BY category ORDER BY total DESC LIMIT 8
	`, userID, month)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	var totalAssets float64
	_ = s.store.DB.Get(&totalAssets, `SELECT COALESCE(SUM(balance), 0) FROM fin_accounts WHERE user_id = $1`, userID)

	return c.JSON(http.StatusOK, map[string]any{
		"ym":           month,
		"income":       summary.Income,
		"expense":      summary.Expense,
		"net":          summary.Expense - summary.Income,
		"count":        summary.Count,
		"total_assets": totalAssets,
		"by_category":  byCategory,
	})
}

type budgetPayload struct {
	Total      *float64           `json:"total"`
	Categories map[string]float64 `json:"categories"`
}

func (s *Server) handleGetFinBudget(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var row struct {
		Total      *float64        `db:"total"`
		Categories models.JSONMap  `db:"categories"`
	}
	err := s.store.DB.Get(&row, `SELECT total, categories FROM fin_budgets WHERE user_id = $1`, userID)
	if err != nil {
		// No budget yet — return empty shape.
		return c.JSON(http.StatusOK, budgetPayload{Total: nil, Categories: map[string]float64{}})
	}
	categories := map[string]float64{}
	for k, v := range row.Categories {
		if f, ok := v.(float64); ok {
			categories[k] = f
		}
	}
	return c.JSON(http.StatusOK, budgetPayload{Total: row.Total, Categories: categories})
}

func (s *Server) handleSetFinBudget(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req budgetPayload
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	cats := models.JSONMap{}
	for k, v := range req.Categories {
		cats[k] = v
	}
	_, err := s.store.DB.Exec(`
		INSERT INTO fin_budgets (user_id, total, categories, updated_at)
		VALUES ($1, $2, $3, now())
		ON CONFLICT (user_id) DO UPDATE SET total = $2, categories = $3, updated_at = now()
	`, userID, req.Total, cats)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, req)
}

type monthTrend struct {
	Ym      string  `db:"ym" json:"ym"`
	Expense float64 `db:"expense" json:"expense"`
	Income  float64 `db:"income" json:"income"`
}

// handleFinTrend returns the last 6 months of expense/income totals.
func (s *Server) handleFinTrend(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	rows := make([]monthTrend, 0)
	err := s.store.DB.Select(&rows, `
		SELECT to_char(occurred_on, 'YYYY-MM') AS ym,
			COALESCE(SUM(CASE WHEN kind <> 'income' AND amount > 0 THEN amount ELSE 0 END), 0) AS expense,
			COALESCE(SUM(CASE WHEN kind = 'income' OR amount < 0 THEN ABS(amount) ELSE 0 END), 0) AS income
		FROM fin_transactions
		WHERE user_id = $1 AND occurred_on >= (date_trunc('month', now()) - interval '5 months')
		GROUP BY ym ORDER BY ym ASC
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, rows)
}
