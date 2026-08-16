package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
	"github.com/lib/pq"
)

type contactView struct {
	ID            uuid.UUID `json:"id"`
	Name          string    `json:"name"`
	Relation      string    `json:"relation"`
	Closeness     string    `json:"closeness"`
	Email         string    `json:"email,omitempty"`
	Phone         string    `json:"phone,omitempty"`
	Birthday      string    `json:"birthday,omitempty"`
	Note          string    `json:"note,omitempty"`
	LastContacted string    `json:"last_contacted,omitempty"`
	DaysSince     *int      `json:"days_since,omitempty"`
	ReachOut      bool      `json:"reach_out"`
	CreatedAt     time.Time `json:"created_at"`
}

type contactRequest struct {
	Name      string `json:"name"`
	Relation  string `json:"relation"`
	Closeness string `json:"closeness"`
	Email     string `json:"email"`
	Phone     string `json:"phone"`
	Birthday  string `json:"birthday"`
	Note      string `json:"note"`
}

func attrString(attrs models.JSONMap, key string) string {
	if attrs == nil {
		return ""
	}
	if v, ok := attrs[key]; ok {
		if s, ok := v.(string); ok {
			return s
		}
	}
	return ""
}

func cadenceForCloseness(closeness string) int {
	switch closeness {
	case "core":
		return 14
	case "close":
		return 30
	default:
		return 90
	}
}

func toContactView(node models.LifeNode) contactView {
	closeness := attrString(node.Attributes, "closeness")
	if closeness == "" {
		closeness = "acquaintance"
	}
	cv := contactView{
		ID:            node.ID,
		Name:          node.Title,
		Relation:      attrString(node.Attributes, "relation"),
		Closeness:     closeness,
		Email:         attrString(node.Attributes, "email"),
		Phone:         attrString(node.Attributes, "phone"),
		Birthday:      attrString(node.Attributes, "birthday"),
		Note:          attrString(node.Attributes, "note"),
		LastContacted: attrString(node.Attributes, "last_contacted"),
		CreatedAt:     node.CreatedAt,
	}
	if cv.LastContacted != "" {
		if t, err := time.Parse(time.RFC3339, cv.LastContacted); err == nil {
			days := int(time.Since(t).Hours() / 24)
			cv.DaysSince = &days
			cv.ReachOut = days > cadenceForCloseness(closeness)
		}
	} else {
		cv.ReachOut = true
	}
	return cv
}

func (s *Server) loadPersonNode(userID, id uuid.UUID) (*models.LifeNode, error) {
	var node models.LifeNode
	err := s.store.DB.Get(&node, `
		SELECT id, user_id, type, domain, title, body, status, due_date, tags, attributes, created_at, updated_at
		FROM life_nodes WHERE id = $1 AND user_id = $2 AND type = 'person'
	`, id, userID)
	if err != nil {
		return nil, err
	}
	return &node, nil
}

func (s *Server) handleListContacts(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var nodes []models.LifeNode
	err := s.store.DB.Select(&nodes, `
		SELECT id, user_id, type, domain, title, body, status, due_date, tags, attributes, created_at, updated_at
		FROM life_nodes WHERE user_id = $1 AND type = 'person' AND status <> 'archived'
		ORDER BY created_at DESC
	`, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	views := make([]contactView, 0, len(nodes))
	for _, n := range nodes {
		views = append(views, toContactView(n))
	}
	return c.JSON(http.StatusOK, views)
}

func (s *Server) handleCreateContact(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	var req contactRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Name) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "name is required")
	}
	closeness := req.Closeness
	if closeness == "" {
		closeness = "acquaintance"
	}
	attrs := models.JSONMap{
		"relation":  req.Relation,
		"closeness": closeness,
		"email":     req.Email,
		"phone":     req.Phone,
		"birthday":  req.Birthday,
		"note":      req.Note,
	}
	var id uuid.UUID
	err := s.store.DB.QueryRow(`
		INSERT INTO life_nodes (user_id, type, title, status, tags, attributes, created_at, updated_at)
		VALUES ($1, 'person', $2, 'active', $3, $4, now(), now()) RETURNING id
	`, userID, req.Name, pq.Array([]string{"联系人"}), attrs).Scan(&id)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": id})
}

func (s *Server) handleUpdateContact(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	node, err := s.loadPersonNode(userID, id)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "contact not found")
	}
	var req contactRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if node.Attributes == nil {
		node.Attributes = models.JSONMap{}
	}
	title := node.Title
	if strings.TrimSpace(req.Name) != "" {
		title = req.Name
	}
	setIf := func(key, val string) {
		if val != "" {
			node.Attributes[key] = val
		}
	}
	setIf("relation", req.Relation)
	setIf("closeness", req.Closeness)
	setIf("email", req.Email)
	setIf("phone", req.Phone)
	setIf("birthday", req.Birthday)
	setIf("note", req.Note)

	_, err = s.store.DB.Exec(`
		UPDATE life_nodes SET title = $1, attributes = $2, updated_at = now()
		WHERE id = $3 AND user_id = $4
	`, title, node.Attributes, id, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{"id": id})
}

func (s *Server) handleDeleteContact(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	if _, err := s.store.DB.Exec(`DELETE FROM life_nodes WHERE id = $1 AND user_id = $2 AND type = 'person'`, id, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.NoContent(http.StatusNoContent)
}

func (s *Server) handleMarkContacted(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	node, err := s.loadPersonNode(userID, id)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "contact not found")
	}
	if node.Attributes == nil {
		node.Attributes = models.JSONMap{}
	}
	node.Attributes["last_contacted"] = time.Now().UTC().Format(time.RFC3339)
	if _, err := s.store.DB.Exec(`UPDATE life_nodes SET attributes = $1, updated_at = now() WHERE id = $2 AND user_id = $3`, node.Attributes, id, userID); err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{"id": id, "last_contacted": node.Attributes["last_contacted"]})
}

type personRecord struct {
	ID        uuid.UUID `db:"id" json:"id"`
	Category  string    `db:"category" json:"category"`
	Title     string    `db:"title" json:"title"`
	Detail    *string   `db:"detail" json:"detail,omitempty"`
	EventDate *string   `db:"event_date" json:"event_date,omitempty"`
	Amount    *float64  `db:"amount" json:"amount,omitempty"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

type createPersonRecordRequest struct {
	Category  string   `json:"category"`
	Title     string   `json:"title"`
	Detail    string   `json:"detail"`
	EventDate string   `json:"event_date"`
	Amount    *float64 `json:"amount"`
}

func (s *Server) handleGetContact(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	node, err := s.loadPersonNode(userID, id)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "contact not found")
	}
	records := make([]personRecord, 0)
	err = s.store.DB.Select(&records, `
		SELECT id, category, title, detail, to_char(event_date, 'YYYY-MM-DD') AS event_date, amount, created_at
		FROM person_records WHERE person_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 100
	`, id, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusOK, map[string]any{
		"contact": toContactView(*node),
		"records": records,
	})
}

func (s *Server) handleCreatePersonRecord(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	if _, err := s.loadPersonNode(userID, id); err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "contact not found")
	}
	var req createPersonRecordRequest
	if err := c.Bind(&req); err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, err.Error())
	}
	if strings.TrimSpace(req.Title) == "" {
		return echo.NewHTTPError(http.StatusBadRequest, "title is required")
	}
	if req.Category == "" {
		req.Category = "achievement"
	}
	var detail *string
	if strings.TrimSpace(req.Detail) != "" {
		detail = &req.Detail
	}
	var eventDate *string
	if strings.TrimSpace(req.EventDate) != "" {
		eventDate = &req.EventDate
	}
	var recID uuid.UUID
	err = s.store.DB.QueryRow(`
		INSERT INTO person_records (user_id, person_id, category, title, detail, event_date, amount)
		VALUES ($1, $2, $3, $4, $5, $6::date, $7) RETURNING id
	`, userID, id, req.Category, req.Title, detail, eventDate, req.Amount).Scan(&recID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}
	return c.JSON(http.StatusCreated, map[string]any{"id": recID})
}
