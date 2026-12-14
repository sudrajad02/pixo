package chat

import (
	"context"

	"gorm.io/gorm"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository {
	return &Repository{db: db}
}

func (r *Repository) Create(ctx context.Context, msg *Message) error {
	return r.db.WithContext(ctx).Create(msg).Error
}

func (r *Repository) ListGlobalBySpace(ctx context.Context, spaceID uint64, limit int, beforeUUID string) ([]Message, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}

	q := r.db.WithContext(ctx).
		Preload("Sender").
		Where("space_id = ? AND scope = ?", spaceID, ScopeGlobal)

	if beforeUUID != "" {
		var anchor struct {
			ID uint64
		}
		if err := r.db.WithContext(ctx).Model(&Message{}).Select("id").Where("uuid = ? AND space_id = ?", beforeUUID, spaceID).First(&anchor).Error; err == nil && anchor.ID > 0 {
			q = q.Where("id < ?", anchor.ID)
		}
	}

	var msgs []Message
	if err := q.Order("id DESC").Limit(limit).Find(&msgs).Error; err != nil {
		return nil, err
	}
	// Reverse to chronological order (oldest -> newest)
	for i, j := 0, len(msgs)-1; i < j; i, j = i+1, j-1 {
		msgs[i], msgs[j] = msgs[j], msgs[i]
	}
	return msgs, nil
}
