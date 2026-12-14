package mapdata

import (
	"encoding/json"
	"time"
)

type MapSummaryDTO struct {
	ID           string          `json:"id"`
	Name         string          `json:"name"`
	Slug         string          `json:"slug"`
	Description  string          `json:"description"`
	ThumbnailURL string          `json:"thumbnail_url"`
	IsTemplate   bool            `json:"is_template"`
	WidthTiles   int             `json:"width_tiles"`
	HeightTiles  int             `json:"height_tiles"`
	TileSize     int             `json:"tile_size"`
	Version      int             `json:"version"`
	CreatedAt    time.Time       `json:"created_at"`
	TilesetAssets json.RawMessage `json:"tileset_assets,omitempty"`
}

type MapObjectDTO struct {
	ID          string          `json:"id"`
	ObjectType  string          `json:"object_type"`
	Label       string          `json:"label"`
	TileX       int             `json:"tile_x"`
	TileY       int             `json:"tile_y"`
	WidthTiles  int             `json:"width_tiles"`
	HeightTiles int             `json:"height_tiles"`
	ConfigJSON  json.RawMessage `json:"config_json"`
}

type MapDetailDTO struct {
	MapSummaryDTO
	TilemapJSON json.RawMessage `json:"tilemap_json"`
	Objects     []MapObjectDTO  `json:"objects"`
}

func ToSummaryDTO(m *Map) MapSummaryDTO {
	var assets json.RawMessage
	if len(m.TilesetAssets) > 0 {
		assets = json.RawMessage(m.TilesetAssets)
	}
	return MapSummaryDTO{
		ID:            m.UUID.String(),
		Name:          m.Name,
		Slug:          m.Slug,
		Description:   m.Description,
		ThumbnailURL:  m.ThumbnailURL,
		IsTemplate:    m.IsTemplate,
		WidthTiles:    m.WidthTiles,
		HeightTiles:   m.HeightTiles,
		TileSize:      m.TileSize,
		Version:       m.Version,
		CreatedAt:     m.CreatedAt,
		TilesetAssets: assets,
	}
}

func ToObjectDTO(o *MapObject) MapObjectDTO {
	cfg := json.RawMessage(`{}`)
	if len(o.ConfigJSON) > 0 {
		cfg = json.RawMessage(o.ConfigJSON)
	}
	return MapObjectDTO{
		ID:          o.UUID.String(),
		ObjectType:  o.ObjectType,
		Label:       o.Label,
		TileX:       o.TileX,
		TileY:       o.TileY,
		WidthTiles:  o.WidthTiles,
		HeightTiles: o.HeightTiles,
		ConfigJSON:  cfg,
	}
}

func ToDetailDTO(m *Map) MapDetailDTO {
	objs := make([]MapObjectDTO, 0, len(m.Objects))
	for i := range m.Objects {
		objs = append(objs, ToObjectDTO(&m.Objects[i]))
	}
	return MapDetailDTO{
		MapSummaryDTO: ToSummaryDTO(m),
		TilemapJSON:   json.RawMessage(m.TilemapJSON),
		Objects:       objs,
	}
}
