package space

import (
	"time"

	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/database"

	"gorm.io/datatypes"
)

const (
	RoleOwner  = "owner"
	RoleMember = "member"
)

type Space struct {
	database.BasePublicModel
	Name            string         `gorm:"size:120;not null" json:"name"`
	Slug            string         `gorm:"size:140;uniqueIndex;not null" json:"slug"`
	InviteCode      string         `gorm:"size:16;uniqueIndex;not null" json:"invite_code"`
	OwnerID         uint64         `gorm:"index;not null" json:"-"`
	MapID           uint64         `gorm:"index;not null" json:"-"`
	MaxParticipants int            `gorm:"not null;default:50" json:"max_participants"`
	SettingsJSON    datatypes.JSON `gorm:"type:jsonb;not null;default:'{}'" json:"settings_json"`
	Owner           user.User      `gorm:"foreignKey:OwnerID" json:"-"`
	Map             mapdata.Map    `gorm:"foreignKey:MapID" json:"-"`
}

type SpaceMember struct {
	ID         uint64    `gorm:"primaryKey;autoIncrement" json:"-"`
	SpaceID    uint64    `gorm:"uniqueIndex:idx_space_user;not null" json:"-"`
	UserID     uint64    `gorm:"uniqueIndex:idx_space_user;not null" json:"-"`
	Role       string    `gorm:"size:24;not null;default:'member'" json:"role"`
	LastSeenAt time.Time `gorm:"not null" json:"last_seen_at"`
	JoinedAt   time.Time `gorm:"not null" json:"joined_at"`
	User       user.User `gorm:"foreignKey:UserID" json:"-"`
}

type WhiteboardState struct {
	ID           uint64         `gorm:"primaryKey;autoIncrement" json:"-"`
	SpaceID      uint64         `gorm:"uniqueIndex:idx_wb_space_obj;not null" json:"-"`
	ObjectUUID   string         `gorm:"size:64;uniqueIndex:idx_wb_space_obj;not null" json:"object_uuid"`
	ElementsJSON datatypes.JSON `gorm:"type:jsonb;not null;default:'[]'" json:"elements"`
	UpdatedAt    time.Time      `json:"updated_at"`
}
