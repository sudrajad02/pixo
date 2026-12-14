package auth

import "time"

type RefreshToken struct {
	ID        uint64     `gorm:"primaryKey;autoIncrement" json:"-"`
	UserID    uint64     `gorm:"index;not null" json:"-"`
	TokenHash string     `gorm:"size:128;uniqueIndex;not null" json:"-"`
	ExpiresAt time.Time  `gorm:"not null" json:"-"`
	RevokedAt *time.Time `json:"-"`
	CreatedAt time.Time  `json:"-"`
}
