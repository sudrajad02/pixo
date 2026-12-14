package mapdata

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestValidateTiledJSON(t *testing.T) {
	// Valid seeded map
	raw, err := os.ReadFile(filepath.Join("..", "..", "platform", "database", "seeddata", "startup-office.json"))
	if err != nil {
		t.Fatalf("read seed map: %v", err)
	}
	res, err := ValidateTiledJSON(raw)
	if err != nil {
		t.Fatalf("expected valid map, got error: %v", err)
	}
	if res.WidthTiles != 32 || res.HeightTiles != 24 || res.TileSize != 32 {
		t.Fatalf("unexpected dimensions: %+v", res)
	}
	if len(res.Objects) < 3 {
		t.Fatalf("expected >= 3 objects, got %d", len(res.Objects))
	}

	// Missing collisions layer
	badNoColl := []byte(`{
		"width": 10, "height": 10, "tilewidth": 32, "tileheight": 32,
		"tilesets": [{"name":"ts","image":"ts.png"}],
		"layers": [
			{"name":"floor","type":"tilelayer","data":[]},
			{"name":"spawns","type":"objectgroup","objects":[{"name":"spawn","x":32,"y":32}]}
		]
	}`)
	if _, err := ValidateTiledJSON(badNoColl); !errors.Is(err, ErrInvalidTiledJSON) {
		t.Fatalf("expected ErrInvalidTiledJSON for missing collisions, got %v", err)
	}

	// Missing spawn objects
	badEmptySpawns := []byte(`{
		"width": 10, "height": 10, "tilewidth": 32, "tileheight": 32,
		"tilesets": [{"name":"ts","image":"ts.png"}],
		"layers": [
			{"name":"floor","type":"tilelayer","data":[]},
			{"name":"collisions","type":"tilelayer","data":[]},
			{"name":"spawns","type":"objectgroup","objects":[]}
		]
	}`)
	if _, err := ValidateTiledJSON(badEmptySpawns); !errors.Is(err, ErrInvalidTiledJSON) {
		t.Fatalf("expected ErrInvalidTiledJSON for empty spawns, got %v", err)
	}
}
