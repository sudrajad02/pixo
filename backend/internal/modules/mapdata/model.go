package mapdata

import (
	"pixo/backend/internal/platform/database"

	"gorm.io/datatypes"
)

type Map struct {
	database.BasePublicModel
	Name          string         `gorm:"size:120;not null" json:"name"`
	Slug          string         `gorm:"size:140;uniqueIndex;not null" json:"slug"`
	Description   string         `gorm:"size:500;not null;default:''" json:"description"`
	ThumbnailURL  string         `gorm:"size:512;not null;default:''" json:"thumbnail_url"`
	IsTemplate    bool           `gorm:"not null;default:false;index" json:"is_template"`
	OwnerID       *uint64        `gorm:"index" json:"-"`
	TilemapJSON   datatypes.JSON `gorm:"type:jsonb;not null" json:"tilemap_json"`
	TilesetAssets datatypes.JSON `gorm:"type:jsonb;not null" json:"tileset_assets"`
	WidthTiles    int            `gorm:"not null" json:"width_tiles"`
	HeightTiles   int            `gorm:"not null" json:"height_tiles"`
	TileSize      int            `gorm:"not null;default:32" json:"tile_size"`
	Version       int            `gorm:"not null;default:1" json:"version"`
	Objects       []MapObject    `gorm:"foreignKey:MapID;constraint:OnDelete:CASCADE" json:"objects,omitempty"`
}

type MapObject struct {
	database.BasePublicModel
	MapID       uint64         `gorm:"index;not null" json:"-"`
	ObjectType  string         `gorm:"size:32;not null" json:"object_type"`
	Label       string         `gorm:"size:120;not null" json:"label"`
	TileX       int            `gorm:"not null" json:"tile_x"`
	TileY       int            `gorm:"not null" json:"tile_y"`
	WidthTiles  int            `gorm:"not null;default:1" json:"width_tiles"`
	HeightTiles int            `gorm:"not null;default:1" json:"height_tiles"`
	ConfigJSON  datatypes.JSON `gorm:"type:jsonb;not null" json:"config_json"`
}
