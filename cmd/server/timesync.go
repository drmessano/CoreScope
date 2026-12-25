package main

// timeSyncClause is the SQL condition for /api/nodes?time=. Unknown values do
// not filter; a database without the columns has no time nodes.
func timeSyncClause(filter string, hasCols bool) string {
	var clause string
	switch filter {
	case "any":
		clause = "time_stratum IS NOT NULL"
	case "source":
		clause = "time_stratum = 1"
	case "relay":
		clause = "time_stratum > 1"
	default:
		return ""
	}
	if !hasCols {
		return "0"
	}
	return clause
}
