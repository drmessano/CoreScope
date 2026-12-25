package main

// Time sync adverts (meshcore-timesync): a node that offers its clock sets bit
// 0x0001 of the advert's feat1 field and puts its stratum in bits 8-11.
// Stratum 1 has its own time source, 2 and up relay one. A stratum of 0 is
// what meshcore-timesync 1.0 sends and means 1.
const (
	timeFeat1Offered      = 0x0001
	timeFeat1StratumShift = 8
	timeFeat1StratumMask  = 0x0F00
)

// timeStratum returns the stratum an advert offers, or nil if it offers no time.
func timeStratum(feat1 *int) *int {
	if feat1 == nil || *feat1&timeFeat1Offered == 0 {
		return nil
	}
	stratum := (*feat1 & timeFeat1StratumMask) >> timeFeat1StratumShift
	if stratum == 0 {
		stratum = 1
	}
	return &stratum
}

// SetNodeTimeStratum records what a node's advert says about time. An advert
// without the mark clears an earlier one; an advert older than the recorded one
// is ignored. Nodes that never offered time are not written to.
func (s *Store) SetNodeTimeStratum(pubKey string, feat1 *int, at string) error {
	stratum := timeStratum(feat1)
	_, err := s.db.Exec(`UPDATE nodes SET time_stratum = ?1, time_advert_at = ?2
		WHERE public_key = ?3
		AND (?1 IS NOT NULL OR time_stratum IS NOT NULL)
		AND (time_advert_at IS NULL OR time_advert_at <= ?2)`, stratum, at, pubKey)
	if err != nil {
		s.Stats.WriteErrors.Add(1)
	}
	return err
}
