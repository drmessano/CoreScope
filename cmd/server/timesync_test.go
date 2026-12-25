package main

import "testing"

func TestTimeSyncClause(t *testing.T) {
	for _, c := range []struct {
		filter  string
		hasCols bool
		want    string
	}{
		{"", true, ""},
		{"bogus", true, ""},
		{"any", true, "time_stratum IS NOT NULL"},
		{"source", true, "time_stratum = 1"},
		{"relay", true, "time_stratum > 1"},
		{"any", false, "0"},
	} {
		if got := timeSyncClause(c.filter, c.hasCols); got != c.want {
			t.Errorf("timeSyncClause(%q, %v) = %q, want %q", c.filter, c.hasCols, got, c.want)
		}
	}
}
