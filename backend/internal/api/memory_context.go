package api

import (
	"net/http"

	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/google/uuid"
	"github.com/labstack/echo/v4"
)

func (s *Server) loadNode(userID, id uuid.UUID) (*models.LifeNode, error) {
	var node models.LifeNode
	err := s.store.DB.Get(&node, `
		SELECT id, user_id, type, domain, title, body, status, due_date, tags, attributes, created_at, updated_at
		FROM life_nodes WHERE id = $1 AND user_id = $2
	`, id, userID)
	if err != nil {
		return nil, err
	}
	return &node, nil
}

func (s *Server) handleGetMemoryNode(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	node, err := s.loadNode(userID, id)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "memory not found")
	}
	return c.JSON(http.StatusOK, node)
}

type contextEdge struct {
	RelationID uuid.UUID `json:"relation_id"`
	Relation   string    `json:"relation"`
	Direction  string    `json:"direction"` // out|in
	Node       models.LifeNode `json:"node"`
}

// handleMemoryContext implements a lightweight "context recovery": given a
// memory node, return it together with its surrounding context — explicitly
// linked nodes (via the relations graph) and guessed-related nodes that share
// tags — plus provenance (source + event time).
func (s *Server) handleMemoryContext(c echo.Context) error {
	userID := c.Get("user_id").(uuid.UUID)
	id, err := uuid.Parse(c.Param("id"))
	if err != nil {
		return echo.NewHTTPError(http.StatusBadRequest, "invalid id")
	}
	node, err := s.loadNode(userID, id)
	if err != nil {
		return echo.NewHTTPError(http.StatusNotFound, "memory not found")
	}

	// Explicit links via relations graph (both directions).
	type edgeRow struct {
		RelationID uuid.UUID `db:"relation_id"`
		Relation   string    `db:"relation"`
		Direction  string    `db:"direction"`
		models.LifeNode
	}
	rows := make([]edgeRow, 0)
	err = s.store.DB.Select(&rows, `
		SELECT r.id AS relation_id, r.relation AS relation, 'out' AS direction,
		       n.id, n.user_id, n.type, n.domain, n.title, n.body, n.status, n.due_date, n.tags, n.attributes, n.created_at, n.updated_at
		FROM relations r JOIN life_nodes n ON n.id = r.to_node
		WHERE r.from_node = $1 AND n.user_id = $2
		UNION ALL
		SELECT r.id AS relation_id, r.relation AS relation, 'in' AS direction,
		       n.id, n.user_id, n.type, n.domain, n.title, n.body, n.status, n.due_date, n.tags, n.attributes, n.created_at, n.updated_at
		FROM relations r JOIN life_nodes n ON n.id = r.from_node
		WHERE r.to_node = $1 AND n.user_id = $2
		LIMIT 50
	`, id, userID)
	if err != nil {
		return echo.NewHTTPError(http.StatusInternalServerError, err.Error())
	}

	explicit := make([]contextEdge, 0, len(rows))
	explicitIDs := map[uuid.UUID]bool{id: true}
	for _, r := range rows {
		explicit = append(explicit, contextEdge{RelationID: r.RelationID, Relation: r.Relation, Direction: r.Direction, Node: r.LifeNode})
		explicitIDs[r.LifeNode.ID] = true
	}

	// Guessed related: other nodes sharing at least one tag, ranked by overlap.
	guessed := make([]models.LifeNode, 0)
	if len(node.Tags) > 0 {
		var candidates []models.LifeNode
		err = s.store.DB.Select(&candidates, `
			SELECT id, user_id, type, domain, title, body, status, due_date, tags, attributes, created_at, updated_at
			FROM life_nodes
			WHERE user_id = $1 AND id <> $2 AND tags && $3
			ORDER BY updated_at DESC LIMIT 20
		`, userID, id, node.Tags)
		if err == nil {
			for _, cand := range candidates {
				if explicitIDs[cand.ID] {
					continue
				}
				guessed = append(guessed, cand)
				if len(guessed) >= 6 {
					break
				}
			}
		}
	}

	// Provenance.
	source := attrString(node.Attributes, "source")
	if source == "" {
		source = node.Type
	}
	eventAt := node.CreatedAt.Format("2006-01-02T15:04:05Z07:00")
	for _, key := range []string{"date", "occurredAt", "start", "eventAt"} {
		if v := attrString(node.Attributes, key); v != "" {
			eventAt = v
			break
		}
	}

	return c.JSON(http.StatusOK, map[string]any{
		"node":     node,
		"explicit": explicit,
		"related":  guessed,
		"provenance": map[string]any{
			"source":   source,
			"event_at": eventAt,
		},
	})
}
