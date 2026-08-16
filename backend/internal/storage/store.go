package storage

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"
)

type Store struct {
	DB  *sqlx.DB
	RDB *redis.Client
}

func New(ctx context.Context, dbURL, redisURL string) (*Store, error) {
	db, err := sqlx.Connect("postgres", dbURL)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(10)
	db.SetConnMaxLifetime(5 * time.Minute)

	redisOptions, err := parseRedisOptions(redisURL)
	if err != nil {
		db.Close()
		return nil, fmt.Errorf("parse redis URL: %w", err)
	}
	rdb := redis.NewClient(redisOptions)
	if err := rdb.Ping(ctx).Err(); err != nil {
		rdb.Close()
		db.Close()
		return nil, fmt.Errorf("connect redis: %w", err)
	}

	return &Store{DB: db, RDB: rdb}, nil
}

func parseRedisOptions(redisURL string) (*redis.Options, error) {
	if strings.Contains(redisURL, "://") {
		return redis.ParseURL(redisURL)
	}
	return &redis.Options{Addr: redisURL}, nil
}

func (s *Store) Close() error {
	if s.RDB != nil {
		s.RDB.Close()
	}
	return s.DB.Close()
}

func (s *Store) Migrate() error {
	schema := `
CREATE TABLE IF NOT EXISTS users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text UNIQUE NOT NULL,
    password_hash text,
    timezone text NOT NULL DEFAULT 'Asia/Shanghai',
    locale text NOT NULL DEFAULT 'zh',
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	token_hash text NOT NULL,
	expires_at timestamptz NOT NULL,
	used_at timestamptz,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_reset_user_expires ON password_reset_tokens(user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS connectors (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    provider text NOT NULL,
    credentials jsonb NOT NULL DEFAULT '{}',
    is_active boolean NOT NULL DEFAULT true,
    last_sync_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS life_nodes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    type text NOT NULL,
    domain text,
    title text NOT NULL,
    body text,
    status text NOT NULL DEFAULT 'active',
    due_date timestamptz,
    tags text[] NOT NULL DEFAULT '{}',
    attributes jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nodes_user_status ON life_nodes(user_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_nodes_user_domain ON life_nodes(user_id, domain);

CREATE TABLE IF NOT EXISTS rooms (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	name text NOT NULL,
	icon text NOT NULL DEFAULT '🏠',
	sort_order int NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rooms_user_sort ON rooms(user_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS containers (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	room_id uuid REFERENCES rooms(id) ON DELETE SET NULL,
	name text NOT NULL,
	icon text NOT NULL DEFAULT '📦',
	parent_container_id uuid REFERENCES containers(id),
	sort_order int NOT NULL DEFAULT 0,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_containers_user_room ON containers(user_id, room_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS item_details (
	node_id uuid PRIMARY KEY REFERENCES life_nodes(id) ON DELETE CASCADE,
	room_id uuid REFERENCES rooms(id),
	container_id uuid REFERENCES containers(id),
	location_note text,
	expiry_date date,
	expiry_remind_days int NOT NULL DEFAULT 30,
	is_document boolean NOT NULL DEFAULT false,
	document_type varchar(32),
	document_number text,
	issuing_authority text,
	purchase_date date,
	purchase_price numeric(10,2),
	purchase_currency varchar(3) NOT NULL DEFAULT 'CNY',
	retailer text,
	visual_hash text,
	primary_image_url text,
	gallery_urls text[] NOT NULL DEFAULT '{}',
	quantity int NOT NULL DEFAULT 1,
	unit varchar(16),
	condition varchar(16) NOT NULL DEFAULT 'good',
	is_lent boolean NOT NULL DEFAULT false,
	lent_to text,
	updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_items_room ON item_details(room_id);
CREATE INDEX IF NOT EXISTS idx_items_container ON item_details(container_id);
CREATE INDEX IF NOT EXISTS idx_items_expiry ON item_details(expiry_date) WHERE expiry_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_items_document ON item_details(is_document, expiry_date) WHERE is_document = true;

CREATE TABLE IF NOT EXISTS item_tags (
	item_id uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
	tag text NOT NULL,
	confidence float NOT NULL DEFAULT 1.0,
	source varchar(32),
	PRIMARY KEY (item_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_item_tags_tag ON item_tags(tag);

CREATE TABLE IF NOT EXISTS relations (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	from_node uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
	to_node uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
	relation text NOT NULL,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_node, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_relations_to ON relations(to_node, created_at DESC);

CREATE TABLE IF NOT EXISTS item_visual_fingerprints (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	node_id uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
	visual_hash text NOT NULL,
	embedding jsonb,
	image_url text,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_item_visual_user_hash ON item_visual_fingerprints(user_id, visual_hash);

CREATE TABLE IF NOT EXISTS reminders (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	node_id uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
	title text NOT NULL,
	remind_at timestamptz NOT NULL,
	repeat_rule jsonb,
	is_done boolean NOT NULL DEFAULT false,
	source text,
	created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reminders_user_time ON reminders(user_id, remind_at) WHERE is_done = false;

CREATE TABLE IF NOT EXISTS medications (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	name text NOT NULL,
	dosage text,
	frequency text,
	schedule jsonb,
	start_date date,
	end_date date,
	ocr_raw text,
	image_url text,
	location_reminder jsonb,
	created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_briefs (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id uuid REFERENCES users(id) ON DELETE CASCADE,
	local_day text NOT NULL,
	content text NOT NULL,
	audio_url text,
	is_read boolean NOT NULL DEFAULT false,
	generated_at timestamptz NOT NULL DEFAULT now(),
	UNIQUE (user_id, local_day)
);
CREATE INDEX IF NOT EXISTS idx_daily_briefs_user_day ON daily_briefs(user_id, local_day DESC);

CREATE TABLE IF NOT EXISTS today_cards (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    local_day text NOT NULL,
    slot text NOT NULL DEFAULT 'task',
    node_id uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
    title text NOT NULL,
    body text,
    severity int NOT NULL DEFAULT 1,
    action_label text,
    fingerprints text[] NOT NULL DEFAULT '{}',
    dismissed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_today_user_day ON today_cards(user_id, local_day, slot, severity DESC);

CREATE TABLE IF NOT EXISTS fingerprints (
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    hash text NOT NULL,
    source text NOT NULL,
    is_muted boolean NOT NULL DEFAULT false,
    dismissed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, hash)
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    role text NOT NULL,
    content text NOT NULL,
    actions jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS energy_readings (
    time timestamptz NOT NULL,
    user_id uuid NOT NULL,
    value int NOT NULL CHECK (value BETWEEN 0 AND 100),
    note text,
    is_weekend boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS memory_embeddings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    qdrant_id text NOT NULL UNIQUE,
    source text NOT NULL,
    content_preview text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS kv_store (
    key text PRIMARY KEY,
    value jsonb NOT NULL,
    tier text NOT NULL,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_kv_store_tier ON kv_store(tier);
CREATE INDEX IF NOT EXISTS idx_kv_store_expires_at ON kv_store(expires_at);

-- ── Finance module ──
CREATE TABLE IF NOT EXISTS fin_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL,
    type text NOT NULL DEFAULT 'depository',
    currency text NOT NULL DEFAULT 'CNY',
    balance numeric(14,2) NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fin_accounts_user ON fin_accounts(user_id, created_at);

CREATE TABLE IF NOT EXISTS fin_transactions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    account_id uuid REFERENCES fin_accounts(id) ON DELETE SET NULL,
    occurred_on date NOT NULL DEFAULT CURRENT_DATE,
    name text NOT NULL,
    amount numeric(14,2) NOT NULL,
    currency text NOT NULL DEFAULT 'CNY',
    category text NOT NULL DEFAULT 'uncategorized',
    kind text NOT NULL DEFAULT 'expense',
    note text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fin_tx_user_date ON fin_transactions(user_id, occurred_on DESC);

-- ── Relationships: per-person interaction records (person = life_nodes type 'person') ──
CREATE TABLE IF NOT EXISTS person_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    person_id uuid REFERENCES life_nodes(id) ON DELETE CASCADE,
    category text NOT NULL DEFAULT 'achievement',
    title text NOT NULL,
    detail text,
    event_date date,
    amount numeric(14,2),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_person_records_person ON person_records(person_id, created_at DESC);

-- ── Health module: metric / lab readings ──
CREATE TABLE IF NOT EXISTS health_readings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    person_key text NOT NULL DEFAULT 'self',
    name text NOT NULL,
    value numeric(14,4) NOT NULL,
    unit text NOT NULL DEFAULT '',
    low numeric(14,4),
    high numeric(14,4),
    flag text,
    measured_at date NOT NULL DEFAULT CURRENT_DATE,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_health_readings_user_name ON health_readings(user_id, name, measured_at);

-- ── Finance budget (one row per user) ──
CREATE TABLE IF NOT EXISTS fin_budgets (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    total numeric(14,2),
    categories jsonb NOT NULL DEFAULT '{}',
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Medication daily check-in log ──
CREATE TABLE IF NOT EXISTS med_log (
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    day date NOT NULL,
    med_name text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, day, med_name)
);
CREATE INDEX IF NOT EXISTS idx_med_log_user_day ON med_log(user_id, day);

-- ── Fitness ──
CREATE TABLE IF NOT EXISTS workouts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    name text NOT NULL,
    workout_date date NOT NULL DEFAULT CURRENT_DATE,
    duration_min int NOT NULL DEFAULT 0,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_workouts_user_date ON workouts(user_id, workout_date DESC);

-- ── Music ──
CREATE TABLE IF NOT EXISTS music_tracks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    artist text,
    playlist text NOT NULL DEFAULT '我喜欢的',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_music_user ON music_tracks(user_id, playlist);

-- ── Dictionary ──
CREATE TABLE IF NOT EXISTS dict_words (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    word text NOT NULL,
    reading text,
    definition text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_dict_user ON dict_words(user_id, created_at DESC);

-- ── Reading list ──
CREATE TABLE IF NOT EXISTS reading_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    url text,
    status text NOT NULL DEFAULT 'unread',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reading_user ON reading_items(user_id, created_at DESC);

-- ── Chores ──
CREATE TABLE IF NOT EXISTS chores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    assignee text,
    due_date date,
    state text NOT NULL DEFAULT 'todo',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chores_user ON chores(user_id, state, created_at DESC);
`
	_, err := s.DB.Exec(schema)
	return err
}

type StorageTier string

const (
	TierDurable StorageTier = "durable"
	TierCache   StorageTier = "cache"
	TierSession StorageTier = "session"
)

type SetOptions struct {
	TTL  time.Duration
	Tier StorageTier
}

func (s *Store) Set(ctx context.Context, key string, value any, tier StorageTier, ttl time.Duration) error {
	switch tier {
	case TierCache, TierSession:
		return s.RDB.Set(ctx, key, value, ttl).Err()
	case TierDurable:
		payload, err := json.Marshal(value)
		if err != nil {
			return err
		}
		var expiresAt *time.Time
		if ttl > 0 {
			t := time.Now().Add(ttl)
			expiresAt = &t
		}
		_, err = s.DB.Exec(`
			INSERT INTO kv_store (key, value, tier, expires_at, updated_at)
			VALUES ($1, $2, $3, $4, now())
			ON CONFLICT (key) DO UPDATE SET value = $2, tier = $3, expires_at = $4, updated_at = now()
		`, key, payload, string(tier), expiresAt)
		return err
	default:
		return fmt.Errorf("unsupported storage tier: %s", tier)
	}
}

func (s *Store) Get(ctx context.Context, key string, tier StorageTier) (string, error) {
	switch tier {
	case TierCache, TierSession:
		return s.RDB.Get(ctx, key).Result()
	case TierDurable:
		var raw sql.NullString
		err := s.DB.Get(&raw, `
			SELECT value::text
			FROM kv_store
			WHERE key = $1
			AND (expires_at IS NULL OR expires_at > now())
		`, key)
		if err != nil {
			return "", err
		}
		if !raw.Valid {
			return "", sql.ErrNoRows
		}
		return raw.String, nil
	default:
		return "", fmt.Errorf("unsupported storage tier: %s", tier)
	}
}

func (s *Store) Delete(ctx context.Context, key string, tier StorageTier) error {
	switch tier {
	case TierCache, TierSession:
		return s.RDB.Del(ctx, key).Err()
	case TierDurable:
		_, err := s.DB.Exec(`DELETE FROM kv_store WHERE key = $1`, key)
		return err
	default:
		return fmt.Errorf("unsupported storage tier: %s", tier)
	}
}
