package realtime

import (
	"math"
	"sort"
)

const (
	ConnectRadiusTiles    = 3.5
	DisconnectRadiusTiles = 4.2
)

type PlayerState struct {
	UserID     uint64
	UserUUID   string
	Name       string
	AvatarKey  string
	AvatarURL  string
	X          float64
	Y          float64
	Dir        string
	Moving     bool
	ZoneID     string
	Status     string
	StatusText string
	MicOn      bool
	CamOn      bool
	Dirty      bool
}

func (p *PlayerState) Snapshot() PlayerSnapshot {
	return PlayerSnapshot{
		UserUUID:   p.UserUUID,
		Name:       p.Name,
		AvatarKey:  p.AvatarKey,
		AvatarURL:  p.AvatarURL,
		X:          p.X,
		Y:          p.Y,
		Dir:        p.Dir,
		Moving:     p.Moving,
		ZoneID:     p.ZoneID,
		Status:     p.Status,
		StatusText: p.StatusText,
		MicOn:      p.MicOn,
		CamOn:      p.CamOn,
	}
}

// ComputeProximityPeers calculates connected peers for every player in the room:
//   - Private Zone (zoneId != ""): connects to all players sharing the exact same zoneId,
//     strictly isolated from players outside or in other zones.
//   - Open Area (zoneId == ""): Euclidean distance in tiles with hysteresis
//     (connect <= 3.5 tiles, disconnect > 4.2 tiles) to prevent flicker at boundaries.
func ComputeProximityPeers(
	players map[string]*PlayerState,
	tileSize int,
	previous map[string]map[string]bool,
) map[string][]string {
	if tileSize <= 0 {
		tileSize = 32
	}
	connectPx := ConnectRadiusTiles * float64(tileSize)
	disconnectPx := DisconnectRadiusTiles * float64(tileSize)
	connectPxSq := connectPx * connectPx
	disconnectPxSq := disconnectPx * disconnectPx

	result := make(map[string][]string, len(players))
	for uuidA, a := range players {
		peers := make([]string, 0)
		prevPeers := previous[uuidA]

		for uuidB, b := range players {
			if uuidA == uuidB {
				continue
			}

			if a.ZoneID != "" || b.ZoneID != "" {
				if a.ZoneID != "" && a.ZoneID == b.ZoneID {
					peers = append(peers, uuidB)
				}
				continue
			}

			dx := a.X - b.X
			dy := a.Y - b.Y
			distSq := dx*dx + dy*dy

			wasConnected := prevPeers != nil && prevPeers[uuidB]
			thresholdSq := connectPxSq
			if wasConnected {
				thresholdSq = disconnectPxSq
			}
			if distSq <= thresholdSq || math.Abs(distSq-thresholdSq) < 1e-6 {
				peers = append(peers, uuidB)
			}
		}

		sort.Strings(peers)
		result[uuidA] = peers
	}
	return result
}

func EqualStringSlices(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
