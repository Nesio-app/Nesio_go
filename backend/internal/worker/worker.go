package worker

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/Nesio-app/Nesio_go/internal/connector"
	"github.com/Nesio-app/Nesio_go/internal/models"
	"github.com/Nesio-app/Nesio_go/internal/storage"
	"github.com/google/uuid"
	"github.com/hibiken/asynq"
	"github.com/lib/pq"
)

const (
	taskDailyMaintenance = "maintenance:daily"
	taskDailyBrief       = "maintenance:daily_brief"
	taskSyncConnectors   = "maintenance:sync_connectors"
	taskCheckReminders   = "maintenance:check_reminders"
	taskArchiveOld       = "maintenance:archive_old"
)

type maintenancePayload struct{}

type Worker struct {
	store  *storage.Store
	ctx    context.Context
	cancel context.CancelFunc
	client *asynq.Client
	server *asynq.Server
	sched  *asynq.Scheduler
}

func New(store *storage.Store) *Worker {
	ctx, cancel := context.WithCancel(context.Background())
	redisOptions := store.RDB.Options()
	asynqOptions := asynq.RedisClientOpt{
		Addr:      redisOptions.Addr,
		Username:  redisOptions.Username,
		Password:  redisOptions.Password,
		DB:        redisOptions.DB,
		TLSConfig: redisOptions.TLSConfig,
	}
	server := asynq.NewServer(
		asynqOptions,
		asynq.Config{
			Concurrency: 5,
		},
	)
	sched := asynq.NewScheduler(
		asynqOptions,
		&asynq.SchedulerOpts{},
	)
	client := asynq.NewClient(asynqOptions)
	return &Worker{store: store, ctx: ctx, cancel: cancel, client: client, server: server, sched: sched}
}

func (w *Worker) Start() {
	log.Println("Worker started with Asynq")

	mux := asynq.NewServeMux()
	mux.HandleFunc(taskDailyMaintenance, func(ctx context.Context, task *asynq.Task) error {
		return w.runDailyMaintenance(ctx, task)
	})
	mux.HandleFunc(taskDailyBrief, func(ctx context.Context, task *asynq.Task) error {
		return w.runDailyBriefJob(ctx)
	})
	mux.HandleFunc(taskSyncConnectors, func(ctx context.Context, task *asynq.Task) error {
		return w.runConnectorSyncJob(ctx)
	})
	mux.HandleFunc(taskCheckReminders, func(ctx context.Context, task *asynq.Task) error {
		return w.runCheckRemindersJob(ctx)
	})
	mux.HandleFunc(taskArchiveOld, func(ctx context.Context, task *asynq.Task) error {
		return w.runArchiveOldJob(ctx)
	})

	payload, _ := json.Marshal(maintenancePayload{})
	if _, err := w.sched.Register("@every 1h", asynq.NewTask(taskDailyMaintenance, payload)); err != nil {
		log.Printf("register scheduler error: %v", err)
	}
	if _, err := w.sched.Register("0 8 * * *", asynq.NewTask(taskDailyBrief, payload)); err != nil {
		log.Printf("register daily brief scheduler error: %v", err)
	}
	if _, err := w.sched.Register("0 * * * *", asynq.NewTask(taskSyncConnectors, payload)); err != nil {
		log.Printf("register connector sync scheduler error: %v", err)
	}
	if _, err := w.sched.Register("*/1 * * * *", asynq.NewTask(taskCheckReminders, payload)); err != nil {
		log.Printf("register reminder check scheduler error: %v", err)
	}
	if _, err := w.sched.Register("0 4 * * *", asynq.NewTask(taskArchiveOld, payload)); err != nil {
		log.Printf("register archive scheduler error: %v", err)
	}

	go func() {
		if err := w.sched.Run(); err != nil {
			log.Printf("scheduler stopped: %v", err)
		}
	}()

	if _, err := w.client.EnqueueContext(w.ctx, asynq.NewTask(taskDailyMaintenance, payload)); err != nil {
		log.Printf("enqueue initial maintenance error: %v", err)
	}
	if _, err := w.client.EnqueueContext(w.ctx, asynq.NewTask(taskCheckReminders, payload)); err != nil {
		log.Printf("enqueue initial reminder check error: %v", err)
	}
	if _, err := w.client.EnqueueContext(w.ctx, asynq.NewTask(taskSyncConnectors, payload)); err != nil {
		log.Printf("enqueue initial connector sync error: %v", err)
	}

	if err := w.server.Run(mux); err != nil {
		log.Printf("worker server stopped: %v", err)
	}
}

func (w *Worker) Stop() {
	w.cancel()
	if w.sched != nil {
		w.sched.Shutdown()
	}
	if w.server != nil {
		w.server.Shutdown()
	}
	if w.client != nil {
		if err := w.client.Close(); err != nil {
			log.Printf("worker client close error: %v", err)
		}
	}
}

func (w *Worker) runArchiveOldJob(ctx context.Context) error {
	// Move 7-day old active tasks without due_date to 'later'
	_, err := w.store.DB.ExecContext(ctx, `
		UPDATE life_nodes 
		SET status = 'later', updated_at = now()
		WHERE status = 'active' 
		  AND due_date IS NULL 
		  AND created_at < NOW() - INTERVAL '7 days'
	`)
	if err != nil {
		log.Printf("cleanup later error: %v", err)
		return err
	}

	// Archive 30-day old 'later' tasks
	_, err = w.store.DB.ExecContext(ctx, `
		UPDATE life_nodes 
		SET status = 'archived', updated_at = now()
		WHERE status = 'later' 
		  AND updated_at < NOW() - INTERVAL '30 days'
	`)
	if err != nil {
		log.Printf("cleanup archive error: %v", err)
		return err
	}

	return nil
}

func (w *Worker) runConnectorSyncJob(ctx context.Context) error {
	if err := connector.SyncAllConnectorsWithStore(ctx, w.store); err != nil {
		log.Printf("connector sync error: %v", err)
		return err
	}

	if err := w.runExpiryReminderJob(ctx); err != nil {
		log.Printf("expiry reminder job error: %v", err)
	}

	if err := w.runDocumentReminderJob(ctx); err != nil {
		log.Printf("document reminder job error: %v", err)
	}

	return nil
}

func (w *Worker) runCheckRemindersJob(ctx context.Context) error {
	type reminderRow struct {
		ID         uuid.UUID      `db:"id"`
		UserID     uuid.UUID      `db:"user_id"`
		NodeID     *uuid.UUID     `db:"node_id"`
		Title      string         `db:"title"`
		RemindAt   time.Time      `db:"remind_at"`
		RepeatRule models.JSONMap `db:"repeat_rule"`
		Timezone   string         `db:"timezone"`
	}

	rows := make([]reminderRow, 0)
	err := w.store.DB.SelectContext(ctx, &rows, `
		SELECT r.id, r.user_id, r.node_id, r.title, r.remind_at, r.repeat_rule, u.timezone
		FROM reminders r
		JOIN users u ON u.id = r.user_id
		WHERE r.is_done = false
		  AND remind_at <= NOW()
		ORDER BY remind_at ASC
		LIMIT 200
	`)
	if err != nil {
		return err
	}

	for _, row := range rows {
		location, err := time.LoadLocation(row.Timezone)
		if err != nil {
			location = time.UTC
		}
		fingerprint := "reminder-due:" + row.ID.String() + ":" + row.RemindAt.UTC().Format(time.RFC3339)
		localDay := time.Now().In(location).Format("2006-01-02")
		body := fmt.Sprintf("提醒时间：%s", row.RemindAt.In(location).Format(time.RFC3339))
		_, _ = w.store.DB.ExecContext(ctx, `
			INSERT INTO today_cards (user_id, local_day, slot, node_id, title, body, severity, fingerprints)
			SELECT $1, $2, 'guidance', $3, $4, $5, 2, $6
			WHERE NOT EXISTS (
				SELECT 1 FROM today_cards
				WHERE user_id = $1
				  AND local_day = $2
				  AND fingerprints @> $6
			)
		`, row.UserID, localDay, row.NodeID, row.Title, body, pq.Array([]string{fingerprint}))
		if next, recurring := nextReminderOccurrence(row.RemindAt, time.Now(), row.RepeatRule, location); recurring {
			if _, err := w.store.DB.ExecContext(ctx, `
				UPDATE reminders
				SET remind_at = $1
				WHERE id = $2 AND user_id = $3 AND is_done = false
			`, next, row.ID, row.UserID); err != nil {
				return err
			}
		}
	}

	return nil
}

func nextReminderOccurrence(remindAt, now time.Time, rule models.JSONMap, location *time.Location) (time.Time, bool) {
	if len(rule) == 0 {
		return time.Time{}, false
	}
	if location == nil {
		location = time.UTC
	}
	now = now.In(location)
	scheduled := remindAt.In(location)

	if everyDays := numericRule(rule["every_days"]); everyDays > 0 {
		next := scheduled.AddDate(0, 0, everyDays)
		for !next.After(now) {
			next = next.AddDate(0, 0, everyDays)
		}
		return next.UTC(), true
	}
	if everyMonths := numericRule(rule["every_months"]); everyMonths > 0 {
		next := scheduled.AddDate(0, everyMonths, 0)
		for !next.After(now) {
			next = next.AddDate(0, everyMonths, 0)
		}
		return next.UTC(), true
	}

	weekdays := weekdayRule(rule["weekdays"])
	if len(weekdays) == 0 {
		return time.Time{}, false
	}
	next := scheduled
	for attempts := 0; attempts < 14; attempts++ {
		next = next.AddDate(0, 0, 1)
		if _, matches := weekdays[int(next.Weekday())]; matches && next.After(now) {
			return next.UTC(), true
		}
	}
	return time.Time{}, false
}

func numericRule(value any) int {
	switch number := value.(type) {
	case float64:
		return int(number)
	case float32:
		return int(number)
	case int:
		return number
	case int64:
		return int(number)
	default:
		return 0
	}
}

func weekdayRule(value any) map[int]struct{} {
	weekdays := map[int]struct{}{}
	values, ok := value.([]any)
	if !ok {
		return weekdays
	}
	for _, value := range values {
		weekday := numericRule(value)
		if weekday >= 0 && weekday <= 6 {
			weekdays[weekday] = struct{}{}
		}
	}
	return weekdays
}

func (w *Worker) runDailyMaintenance(ctx context.Context, task *asynq.Task) error {
	if err := w.runArchiveOldJob(ctx); err != nil {
		return err
	}
	if err := w.runConnectorSyncJob(ctx); err != nil {
		return err
	}
	if err := w.runCheckRemindersJob(ctx); err != nil {
		log.Printf("reminder check job error: %v", err)
	}
	if err := w.runDailyBriefJob(ctx); err != nil {
		log.Printf("daily brief generation error: %v", err)
	}

	log.Printf("Daily cleanup and connector sync completed: %s", task.Type())
	return nil
}

func (w *Worker) ensureDailyBriefs(ctx context.Context) error {
	type userRow struct {
		ID       string `db:"id"`
		Timezone string `db:"timezone"`
	}
	users := make([]userRow, 0)
	if err := w.store.DB.Select(&users, `SELECT id::text as id, timezone FROM users`); err != nil {
		return err
	}

	for _, user := range users {
		tz := strings.TrimSpace(user.Timezone)
		if tz == "" {
			tz = "Asia/Shanghai"
		}
		loc, err := time.LoadLocation(tz)
		if err != nil {
			loc = time.FixedZone("UTC", 0)
		}
		nowLocal := time.Now().In(loc)
		if nowLocal.Hour() != 8 {
			continue
		}
		localDay := nowLocal.Format("2006-01-02")

		uid, err := uuid.Parse(user.ID)
		if err != nil {
			continue
		}

		var taskCount int
		var reminderCount int
		var cardCount int
		_ = w.store.DB.Get(&taskCount, `SELECT COUNT(*) FROM life_nodes WHERE user_id = $1 AND type = 'task' AND status IN ('active', 'later')`, uid)
		_ = w.store.DB.Get(&reminderCount, `SELECT COUNT(*) FROM reminders WHERE user_id = $1 AND is_done = false`, uid)
		_ = w.store.DB.Get(&cardCount, `SELECT COUNT(*) FROM today_cards WHERE user_id = $1 AND local_day = $2 AND dismissed_at IS NULL`, uid, localDay)

		content := fmt.Sprintf("早上好。今天待办 %d 项，提醒 %d 条，今日卡片 %d 条。先处理最重要的一条。", taskCount, reminderCount, cardCount)
		_, _ = w.store.DB.Exec(`
			INSERT INTO daily_briefs (user_id, local_day, content)
			VALUES ($1, $2, $3)
			ON CONFLICT (user_id, local_day)
			DO UPDATE SET content = EXCLUDED.content, generated_at = now()
		`, uid, localDay, content)
	}

	return nil
}
