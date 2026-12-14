package user

import (
	"pixo/backend/internal/platform/database"
)

const (
	StatusAvailable = "available"
	StatusBusy      = "busy"
	StatusAway      = "away"
)

var AllowedAvatarKeys = map[string]bool{
	"avatar_alex": true,
	"avatar_maya": true,
	"avatar_kai":  true,
	"avatar_luna": true,
	"avatar_leo":  true,
	"avatar_zoe":  true,
	"avatar_omar": true,
	"avatar_hana": true,
	"avatar_rio":  true,
	"avatar_nina": true,
}

type User struct {
	database.BasePublicModel
	Name         string `gorm:"size:100;not null" json:"name"`
	Email        string `gorm:"size:255;uniqueIndex;not null" json:"email"`
	PasswordHash string `gorm:"size:255;not null" json:"-"`
	AvatarKey    string `gorm:"size:64;not null;default:'avatar_alex'" json:"avatar_key"`
	AvatarURL    string `gorm:"size:512;not null;default:''" json:"avatar_url"`
	Status       string `gorm:"size:32;not null;default:'available'" json:"status"`
	StatusText   string `gorm:"size:140;not null;default:''" json:"status_text"`
}
