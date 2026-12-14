package space

import (
	"encoding/json"
	"time"

	"pixo/backend/internal/modules/mapdata"
)

type CreateSpaceRequest struct {
	Name            string          `json:"name" binding:"required,min=2,max=120"`
	MapUUID         string          `json:"map_uuid" binding:"required,uuid"`
	MaxParticipants int             `json:"max_participants" binding:"omitempty,min=2,max=200"`
	SettingsJSON    json.RawMessage `json:"settings_json"`
}

type UpdateSpaceRequest struct {
	Name            *string         `json:"name" binding:"omitempty,min=2,max=120"`
	MapUUID         *string         `json:"map_uuid" binding:"omitempty,uuid"`
	MaxParticipants *int            `json:"max_participants" binding:"omitempty,min=2,max=200"`
	SettingsJSON    json.RawMessage `json:"settings_json"`
}

type JoinByCodeRequest struct {
	InviteCode string `json:"invite_code" binding:"required,min=4,max=16"`
}

type CreateObjectRequest struct {
	ObjectType  string          `json:"object_type" binding:"required,oneof=whiteboard embed portal"`
	Label       string          `json:"label" binding:"required,min=1,max=120"`
	TileX       int             `json:"tile_x" binding:"min=0,max=256"`
	TileY       int             `json:"tile_y" binding:"min=0,max=256"`
	WidthTiles  int             `json:"width_tiles" binding:"omitempty,min=1,max=10"`
	HeightTiles int             `json:"height_tiles" binding:"omitempty,min=1,max=10"`
	ConfigJSON  json.RawMessage `json:"config_json"`
}

type UpdateObjectRequest struct {
	Label      *string         `json:"label" binding:"omitempty,min=1,max=120"`
	TileX      *int            `json:"tile_x" binding:"omitempty,min=0,max=256"`
	TileY      *int            `json:"tile_y" binding:"omitempty,min=0,max=256"`
	ConfigJSON json.RawMessage `json:"config_json"`
}

type SaveWhiteboardRequest struct {
	Elements json.RawMessage `json:"elements" binding:"required"`
}

type WhiteboardStateDTO struct {
	ObjectUUID string          `json:"object_uuid"`
	Elements   json.RawMessage `json:"elements"`
	UpdatedAt  *time.Time      `json:"updated_at,omitempty"`
}

type SpaceMemberDTO struct {
	UserID     string    `json:"user_id"`
	Name       string    `json:"name"`
	AvatarKey  string    `json:"avatar_key"`
	AvatarURL  string    `json:"avatar_url"`
	Status     string    `json:"status"`
	Role       string    `json:"role"`
	LastSeenAt time.Time `json:"last_seen_at"`
}

type SpaceDTO struct {
	ID              string                `json:"id"`
	Name            string                `json:"name"`
	Slug            string                `json:"slug"`
	InviteCode      string                `json:"invite_code"`
	OwnerUUID       string                `json:"owner_id"`
	IsOwner         bool                  `json:"is_owner"`
	MaxParticipants int                   `json:"max_participants"`
	OnlineCount     int                   `json:"online_count"`
	SettingsJSON    json.RawMessage       `json:"settings_json"`
	Map             mapdata.MapSummaryDTO `json:"map"`
	CreatedAt       time.Time             `json:"created_at"`
}

type SpaceDetailDTO struct {
	SpaceDTO
	MapDetail mapdata.MapDetailDTO `json:"map_detail"`
	Members   []SpaceMemberDTO     `json:"members"`
}
