package database

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// BasePublicModel implements the Dual-ID strategy:
// ID (uint64) is strictly internal for PostgreSQL B-Tree PK/FK joins and never serialized to JSON.
// UUID is exposed publicly as "id" in API responses, URLs, WebSocket payloads, and LiveKit identities.
type BasePublicModel struct {
	ID        uint64    `gorm:"primaryKey;autoIncrement" json:"-"`
	UUID      uuid.UUID `gorm:"type:uuid;uniqueIndex;not null" json:"id"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

func (b *BasePublicModel) BeforeCreate(tx *gorm.DB) error {
	if b.UUID == uuid.Nil {
		b.UUID = uuid.New()
	}
	return nil
}
