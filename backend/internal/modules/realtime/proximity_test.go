package realtime

import (
	"reflect"
	"testing"
)

func TestComputeProximityPeers_OpenAreaAndHysteresis(t *testing.T) {
	tileSize := 32
	players := map[string]*PlayerState{
		"u1": {UserUUID: "u1", X: 100, Y: 100, ZoneID: ""},
		"u2": {UserUUID: "u2", X: 100 + 3.0*32, Y: 100, ZoneID: ""}, // 3.0 tiles (<= 3.5 -> connect)
		"u3": {UserUUID: "u3", X: 100 + 4.0*32, Y: 100, ZoneID: ""}, // 4.0 tiles (> 3.5, <= 4.2 -> hysteresis band)
		"u4": {UserUUID: "u4", X: 100 + 5.0*32, Y: 100, ZoneID: ""}, // 5.0 tiles (> 4.2 -> never connect)
	}

	// Initially no previous connections -> u1 connects only to u2
	prev := map[string]map[string]bool{}
	res := ComputeProximityPeers(players, tileSize, prev)
	if !reflect.DeepEqual(res["u1"], []string{"u2"}) {
		t.Fatalf("expected u1 peers [u2], got %v", res["u1"])
	}

	// If u1 and u3 WERE previously connected, 4.0 tiles stays connected (hysteresis <= 4.2)
	prev["u1"] = map[string]bool{"u2": true, "u3": true}
	prev["u3"] = map[string]bool{"u1": true}
	res2 := ComputeProximityPeers(players, tileSize, prev)
	if !reflect.DeepEqual(res2["u1"], []string{"u2", "u3"}) {
		t.Fatalf("expected u1 peers [u2 u3] due to hysteresis, got %v", res2["u1"])
	}

	// Move u3 out to 4.3 tiles -> disconnects
	players["u3"].X = 100 + 4.3*32
	res3 := ComputeProximityPeers(players, tileSize, prev)
	if !reflect.DeepEqual(res3["u1"], []string{"u2"}) {
		t.Fatalf("expected u3 to disconnect beyond 4.2 tiles, got %v", res3["u1"])
	}
}

func TestComputeProximityPeers_PrivateZoneIsolation(t *testing.T) {
	tileSize := 32
	players := map[string]*PlayerState{
		"in_a_1":  {UserUUID: "in_a_1", X: 32, Y: 32, ZoneID: "meeting-room-a"},
		"in_a_2":  {UserUUID: "in_a_2", X: 900, Y: 900, ZoneID: "meeting-room-a"}, // far away, same zone -> MUST connect
		"in_b_1":  {UserUUID: "in_b_1", X: 40, Y: 40, ZoneID: "meeting-room-b"},   // adjacent, diff zone -> MUST NOT connect
		"outside": {UserUUID: "outside", X: 36, Y: 36, ZoneID: ""},                // adjacent, open area -> MUST NOT connect
	}

	res := ComputeProximityPeers(players, tileSize, nil)
	if !reflect.DeepEqual(res["in_a_1"], []string{"in_a_2"}) {
		t.Fatalf("expected in_a_1 to connect only with in_a_2, got %v", res["in_a_1"])
	}
	if len(res["in_b_1"]) != 0 {
		t.Fatalf("expected in_b_1 isolated, got %v", res["in_b_1"])
	}
	if len(res["outside"]) != 0 {
		t.Fatalf("expected outside isolated from zones, got %v", res["outside"])
	}
}
