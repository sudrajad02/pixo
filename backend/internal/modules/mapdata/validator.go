package mapdata

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
)

var (
	ErrInvalidTiledJSON = errors.New("invalid Tiled JSON map")
)

type TiledProperty struct {
	Name  string `json:"name"`
	Type  string `json:"type"`
	Value any    `json:"value"`
}

type TiledObject struct {
	ID         int             `json:"id"`
	Name       string          `json:"name"`
	Type       string          `json:"type"`
	X          float64         `json:"x"`
	Y          float64         `json:"y"`
	Width      float64         `json:"width"`
	Height     float64         `json:"height"`
	Properties []TiledProperty `json:"properties"`
}

type TiledLayer struct {
	ID      int           `json:"id"`
	Name    string        `json:"name"`
	Type    string        `json:"type"`
	Width   int           `json:"width"`
	Height  int           `json:"height"`
	Data    []int         `json:"data"`
	Objects []TiledObject `json:"objects"`
}

type TiledTileset struct {
	Name        string `json:"name"`
	Image       string `json:"image"`
	ImageWidth  int    `json:"imagewidth"`
	ImageHeight int    `json:"imageheight"`
	TileWidth   int    `json:"tilewidth"`
	TileHeight  int    `json:"tileheight"`
	FirstGID    int    `json:"firstgid"`
}

type TiledMap struct {
	Width      int            `json:"width"`
	Height     int            `json:"height"`
	TileWidth  int            `json:"tilewidth"`
	TileHeight int            `json:"tileheight"`
	Layers     []TiledLayer   `json:"layers"`
	Tilesets   []TiledTileset `json:"tilesets"`
}

type ParsedObject struct {
	ObjectType  string
	Label       string
	TileX       int
	TileY       int
	WidthTiles  int
	HeightTiles int
	ConfigJSON  []byte
}

type ValidatedMap struct {
	WidthTiles  int
	HeightTiles int
	TileSize    int
	Tilesets    []TiledTileset
	Objects     []ParsedObject
}

// ValidateTiledJSON verifies that the uploaded or seeded Tiled JSON complies with Pixo's layer convention.
func ValidateTiledJSON(raw []byte) (ValidatedMap, error) {
	var tm TiledMap
	if err := json.Unmarshal(raw, &tm); err != nil {
		return ValidatedMap{}, fmt.Errorf("%w: malformed JSON: %v", ErrInvalidTiledJSON, err)
	}
	if tm.Width <= 0 || tm.Height <= 0 || tm.Width > 256 || tm.Height > 256 {
		return ValidatedMap{}, fmt.Errorf("%w: map dimensions must be between 1x1 and 256x256", ErrInvalidTiledJSON)
	}
	if tm.TileWidth <= 0 || tm.TileHeight <= 0 || tm.TileWidth != tm.TileHeight {
		return ValidatedMap{}, fmt.Errorf("%w: tilewidth and tileheight must be equal and positive", ErrInvalidTiledJSON)
	}
	if len(tm.Tilesets) == 0 {
		return ValidatedMap{}, fmt.Errorf("%w: at least one tileset is required", ErrInvalidTiledJSON)
	}

	layersByName := make(map[string]TiledLayer, len(tm.Layers))
	for _, l := range tm.Layers {
		layersByName[strings.ToLower(l.Name)] = l
	}

	floorLayer, hasFloor := layersByName["floor"]
	if !hasFloor || floorLayer.Type != "tilelayer" {
		return ValidatedMap{}, fmt.Errorf("%w: required tilelayer 'floor' is missing", ErrInvalidTiledJSON)
	}

	collLayer, hasColl := layersByName["collisions"]
	if !hasColl || collLayer.Type != "tilelayer" {
		return ValidatedMap{}, fmt.Errorf("%w: required tilelayer 'collisions' is missing", ErrInvalidTiledJSON)
	}

	spawnsLayer, hasSpawns := layersByName["spawns"]
	if !hasSpawns || spawnsLayer.Type != "objectgroup" || len(spawnsLayer.Objects) == 0 {
		return ValidatedMap{}, fmt.Errorf("%w: required objectgroup 'spawns' with at least 1 spawn object is missing", ErrInvalidTiledJSON)
	}

	var parsedObjs []ParsedObject
	if objLayer, ok := layersByName["objects"]; ok && objLayer.Type == "objectgroup" {
		for _, o := range objLayer.Objects {
			props := make(map[string]any, len(o.Properties))
			for _, p := range o.Properties {
				props[p.Name] = p.Value
			}
			objType := strings.TrimSpace(asString(props["objectType"]))
			if objType == "" {
				objType = strings.TrimSpace(o.Type)
			}
			if objType == "" {
				objType = "embed"
			}
			label := strings.TrimSpace(asString(props["label"]))
			if label == "" {
				label = strings.TrimSpace(o.Name)
			}
			if label == "" {
				label = objType
			}

			tileX := int(math.Floor(o.X / float64(tm.TileWidth)))
			tileY := int(math.Floor(o.Y / float64(tm.TileHeight)))
			wTiles := int(math.Max(1, math.Round(o.Width/float64(tm.TileWidth))))
			hTiles := int(math.Max(1, math.Round(o.Height/float64(tm.TileHeight))))

			delete(props, "objectType")
			delete(props, "label")
			cfgBytes, _ := json.Marshal(props)

			parsedObjs = append(parsedObjs, ParsedObject{
				ObjectType:  objType,
				Label:       label,
				TileX:       tileX,
				TileY:       tileY,
				WidthTiles:  wTiles,
				HeightTiles: hTiles,
				ConfigJSON:  cfgBytes,
			})
		}
	}

	return ValidatedMap{
		WidthTiles:  tm.Width,
		HeightTiles: tm.Height,
		TileSize:    tm.TileWidth,
		Tilesets:    tm.Tilesets,
		Objects:     parsedObjs,
	}, nil
}

func asString(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}
