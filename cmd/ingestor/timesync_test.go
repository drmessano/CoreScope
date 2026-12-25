package main

import (
	"database/sql"
	"testing"
)

func TestTimeStratum(t *testing.T) {
	v := func(n int) *int { return &n }
	for _, c := range []struct {
		feat1 *int
		want  int // 0 = no time offered
	}{{nil, 0}, {v(0), 0}, {v(0x0100), 0}, {v(0x0001), 1}, {v(0x0101), 1}, {v(0x0301), 3}} {
		got := timeStratum(c.feat1)
		if (got == nil) != (c.want == 0) || (got != nil && *got != c.want) {
			t.Errorf("timeStratum(%v) = %v, want %d", c.feat1, got, c.want)
		}
	}
}

func TestSetNodeTimeStratum(t *testing.T) {
	s, err := OpenStore(tempDBPath(t))
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if err := s.UpsertNode("aa", "src", "repeater", nil, nil, "2026-01-01T00:00:00Z"); err != nil {
		t.Fatal(err)
	}
	source, relay, none := 0x0101, 0x0201, 0
	check := func(feat1 *int, at string, want int64) {
		t.Helper()
		if err := s.SetNodeTimeStratum("aa", feat1, at); err != nil {
			t.Fatal(err)
		}
		var got sql.NullInt64
		if err := s.db.QueryRow(`SELECT time_stratum FROM nodes WHERE public_key = 'aa'`).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got.Int64 != want || got.Valid != (want != 0) {
			t.Fatalf("after %s: time_stratum = %+v, want %d", at, got, want)
		}
	}
	check(&source, "2026-01-01T02:00:00Z", 1)
	check(&relay, "2026-01-01T01:00:00Z", 1) // older advert: ignored
	check(&relay, "2026-01-01T03:00:00Z", 2)
	check(&none, "2026-01-01T04:00:00Z", 0)
	check(&source, "2026-01-01T03:30:00Z", 0) // older than the advert that cleared it
}
