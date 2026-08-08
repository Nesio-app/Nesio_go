package models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"
)

type JSONMap map[string]any

func (m *JSONMap) Scan(src any) error {
	if src == nil {
		*m = JSONMap{}
		return nil
	}

	var raw []byte
	switch value := src.(type) {
	case []byte:
		raw = value
	case string:
		raw = []byte(value)
	default:
		return fmt.Errorf("unsupported JSONMap scan type %T", src)
	}

	if len(raw) == 0 {
		*m = JSONMap{}
		return nil
	}

	decoded := JSONMap{}
	if err := json.Unmarshal(raw, &decoded); err != nil {
		return err
	}
	*m = decoded
	return nil
}

func (m JSONMap) Value() (driver.Value, error) {
	if m == nil {
		return []byte(`{}`), nil
	}
	return json.Marshal(m)
}

type User struct {
	ID           uuid.UUID `db:"id" json:"id"`
	Email        string    `db:"email" json:"email"`
	PasswordHash string    `db:"password_hash" json:"-"`
	DisplayName  string    `db:"display_name" json:"display_name"`
	Timezone     string    `db:"timezone" json:"timezone"`
	Locale       string    `db:"locale" json:"locale"`
	OnboardedAt  *time.Time `db:"onboarded_at" json:"onboarded_at,omitempty"`
	CreatedAt    time.Time `db:"created_at" json:"created_at"`
}

type Connector struct {
	ID         uuid.UUID `db:"id" json:"id"`
	UserID     uuid.UUID `db:"user_id" json:"user_id"`
	Provider   string    `db:"provider" json:"provider"`
	Credentials JSONMap `db:"credentials" json:"-"`
	IsActive   bool      `db:"is_active" json:"is_active"`
	LastSyncAt *time.Time `db:"last_sync_at" json:"last_sync_at,omitempty"`
	CreatedAt  time.Time `db:"created_at" json:"created_at"`
}

type LifeNode struct {
	ID         uuid.UUID `db:"id" json:"id"`
	UserID     uuid.UUID `db:"user_id" json:"user_id"`
	Type       string    `db:"type" json:"type"`
	Domain     *string   `db:"domain" json:"domain,omitempty"`
	Title      string    `db:"title" json:"title"`
	Body       *string   `db:"body" json:"body,omitempty"`
	Status     string    `db:"status" json:"status"`
	DueDate    *time.Time `db:"due_date" json:"due_date,omitempty"`
	Tags       pq.StringArray  `db:"tags" json:"tags"`
	Attributes JSONMap `db:"attributes" json:"attributes"`
	CreatedAt  time.Time `db:"created_at" json:"created_at"`
	UpdatedAt  time.Time `db:"updated_at" json:"updated_at"`
}

type TodayCard struct {
	ID           uuid.UUID  `db:"id" json:"id"`
	UserID       uuid.UUID  `db:"user_id" json:"user_id"`
	LocalDay     string     `db:"local_day" json:"local_day"`
	Slot         string     `db:"slot" json:"slot"`
	NodeID       *uuid.UUID `db:"node_id" json:"node_id,omitempty"`
	Title        string     `db:"title" json:"title"`
	Body         *string    `db:"body" json:"body,omitempty"`
	Severity     int        `db:"severity" json:"severity"`
	ActionLabel  *string    `db:"action_label" json:"action_label,omitempty"`
	Fingerprints pq.StringArray   `db:"fingerprints" json:"fingerprints"`
	DismissedAt  *time.Time `db:"dismissed_at" json:"dismissed_at,omitempty"`
	CreatedAt    time.Time  `db:"created_at" json:"created_at"`
}

type ChatMessage struct {
	ID        uuid.UUID      `db:"id" json:"id"`
	UserID    uuid.UUID      `db:"user_id" json:"user_id"`
	Role      string         `db:"role" json:"role"`
	Content   string         `db:"content" json:"content"`
	Actions   JSONMap `db:"actions" json:"actions,omitempty"`
	CreatedAt time.Time      `db:"created_at" json:"created_at"`
}

type Signal struct {
	Source    string         `json:"source"`
	AnchorID  string         `json:"anchor_id"`
	Fields    map[string]any `json:"fields"`
	RawData   string         `json:"raw_data"`
	Timestamp time.Time      `json:"timestamp"`
}

type Room struct {
	ID        uuid.UUID `db:"id" json:"id"`
	UserID    uuid.UUID `db:"user_id" json:"user_id"`
	Name      string    `db:"name" json:"name"`
	Icon      string    `db:"icon" json:"icon"`
	SortOrder int       `db:"sort_order" json:"sort_order"`
	CreatedAt time.Time `db:"created_at" json:"created_at"`
}

type Container struct {
	ID                uuid.UUID  `db:"id" json:"id"`
	UserID            uuid.UUID  `db:"user_id" json:"user_id"`
	RoomID            *uuid.UUID `db:"room_id" json:"room_id,omitempty"`
	Name              string     `db:"name" json:"name"`
	Icon              string     `db:"icon" json:"icon"`
	ParentContainerID *uuid.UUID `db:"parent_container_id" json:"parent_container_id,omitempty"`
	SortOrder         int        `db:"sort_order" json:"sort_order"`
	CreatedAt         time.Time  `db:"created_at" json:"created_at"`
}

type ItemDetail struct {
	NodeID            uuid.UUID      `db:"node_id" json:"node_id"`
	RoomID            *uuid.UUID     `db:"room_id" json:"room_id,omitempty"`
	ContainerID       *uuid.UUID     `db:"container_id" json:"container_id,omitempty"`
	LocationNote      *string        `db:"location_note" json:"location_note,omitempty"`
	ExpiryDate        *time.Time     `db:"expiry_date" json:"expiry_date,omitempty"`
	ExpiryRemindDays  int            `db:"expiry_remind_days" json:"expiry_remind_days"`
	IsDocument        bool           `db:"is_document" json:"is_document"`
	DocumentType      *string        `db:"document_type" json:"document_type,omitempty"`
	DocumentNumber    *string        `db:"document_number" json:"document_number,omitempty"`
	IssuingAuthority  *string        `db:"issuing_authority" json:"issuing_authority,omitempty"`
	PurchaseDate      *time.Time     `db:"purchase_date" json:"purchase_date,omitempty"`
	PurchasePrice     *float64       `db:"purchase_price" json:"purchase_price,omitempty"`
	PurchaseCurrency  string         `db:"purchase_currency" json:"purchase_currency"`
	Retailer          *string        `db:"retailer" json:"retailer,omitempty"`
	VisualHash        *string        `db:"visual_hash" json:"visual_hash,omitempty"`
	PrimaryImageURL   *string        `db:"primary_image_url" json:"primary_image_url,omitempty"`
	GalleryURLs       pq.StringArray `db:"gallery_urls" json:"gallery_urls"`
	Quantity          int            `db:"quantity" json:"quantity"`
	Unit              *string        `db:"unit" json:"unit,omitempty"`
	Condition         string         `db:"condition" json:"condition"`
	IsLent            bool           `db:"is_lent" json:"is_lent"`
	LentTo            *string        `db:"lent_to" json:"lent_to,omitempty"`
	UpdatedAt         time.Time      `db:"updated_at" json:"updated_at"`
}
