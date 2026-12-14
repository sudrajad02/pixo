package chat

import (
	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/database"
)

const (
	ScopeGlobal = "global"
	ScopeNearby = "nearby"
)

type Message struct {
	database.BasePublicModel
	SpaceID  uint64    `gorm:"index;not null" json:"-"`
	SenderID uint64    `gorm:"index;not null" json:"-"`
	Scope    string    `gorm:"size:16;not null;default:'global';index" json:"scope"`
	ZoneID   string    `gorm:"size:64;not null;default:''" json:"zone_id"`
	Content  string    `gorm:"type:text;not null" json:"content"`
	Sender   user.User `gorm:"foreignKey:SenderID" json:"-"`
}
