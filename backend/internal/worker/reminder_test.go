package worker

import (
	"testing"
	"time"

	"github.com/Nesio-app/Nesio_go/internal/models"
)

func TestNextReminderOccurrence(t *testing.T) {
	location, err := time.LoadLocation("Asia/Shanghai")
	if err != nil {
		t.Fatalf("load location: %v", err)
	}

	t.Run("daily advances past missed occurrences", func(t *testing.T) {
		scheduled := time.Date(2026, time.March, 1, 9, 0, 0, 0, location)
		now := time.Date(2026, time.March, 4, 10, 0, 0, 0, location)
		next, recurring := nextReminderOccurrence(scheduled, now, models.JSONMap{"every_days": float64(1)}, location)
		if !recurring {
			t.Fatal("recurring = false, want true")
		}
		want := time.Date(2026, time.March, 5, 9, 0, 0, 0, location).UTC()
		if !next.Equal(want) {
			t.Fatalf("next = %s, want %s", next, want)
		}
	})

	t.Run("weekly uses requested weekday", func(t *testing.T) {
		scheduled := time.Date(2026, time.January, 5, 9, 0, 0, 0, location)
		now := scheduled.Add(2 * time.Hour)
		expected := scheduled
		for expected.Weekday() != time.Wednesday {
			expected = expected.AddDate(0, 0, 1)
		}
		next, recurring := nextReminderOccurrence(scheduled, now, models.JSONMap{"weekdays": []any{float64(time.Wednesday)}}, location)
		if !recurring {
			t.Fatal("recurring = false, want true")
		}
		if !next.Equal(expected.UTC()) {
			t.Fatalf("next = %s, want %s", next, expected.UTC())
		}
	})

	t.Run("does not recur without a rule", func(t *testing.T) {
		next, recurring := nextReminderOccurrence(time.Now(), time.Now(), nil, location)
		if recurring || !next.IsZero() {
			t.Fatalf("got next=%s recurring=%v, want no recurrence", next, recurring)
		}
	})
}
