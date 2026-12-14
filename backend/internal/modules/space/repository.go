package space

import (
	"context"
	"errors"
	"time"

	"gorm.io/datatypes"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository {
	return &Repository{db: db}
}

func (r *Repository) Create(ctx context.Context, sp *Space, ownerMember *SpaceMember) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(sp).Error; err != nil {
			return err
		}
		ownerMember.SpaceID = sp.ID
		return tx.Create(ownerMember).Error
	})
}

func (r *Repository) Save(ctx context.Context, sp *Space) error {
	return r.db.WithContext(ctx).Save(sp).Error
}

func (r *Repository) Delete(ctx context.Context, spaceID uint64) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("space_id = ?", spaceID).Delete(&WhiteboardState{}).Error; err != nil {
			return err
		}
		if err := tx.Where("space_id = ?", spaceID).Delete(&SpaceMember{}).Error; err != nil {
			return err
		}
		return tx.Delete(&Space{}, spaceID).Error
	})
}

func (r *Repository) FindBySlug(ctx context.Context, slug string) (*Space, error) {
	var sp Space
	err := r.db.WithContext(ctx).
		Preload("Owner").
		Preload("Map").
		Preload("Map.Objects", func(db *gorm.DB) *gorm.DB {
			return db.Order("id ASC")
		}).
		Where("slug = ?", slug).
		First(&sp).Error
	if err != nil {
		return nil, err
	}
	return &sp, nil
}

func (r *Repository) FindByInviteCode(ctx context.Context, code string) (*Space, error) {
	var sp Space
	err := r.db.WithContext(ctx).
		Preload("Owner").
		Preload("Map").
		Where("invite_code = ?", code).
		First(&sp).Error
	if err != nil {
		return nil, err
	}
	return &sp, nil
}

func (r *Repository) ResolveSpaceIDBySlug(ctx context.Context, slug string) (uint64, error) {
	var row struct {
		ID uint64
	}
	if err := r.db.WithContext(ctx).Model(&Space{}).Select("id").Where("slug = ?", slug).First(&row).Error; err != nil {
		return 0, err
	}
	return row.ID, nil
}

func (r *Repository) ListForUser(ctx context.Context, userID uint64) ([]Space, error) {
	var spaces []Space
	err := r.db.WithContext(ctx).
		Distinct("spaces.*").
		Joins("JOIN space_members sm ON sm.space_id = spaces.id").
		Where("sm.user_id = ?", userID).
		Preload("Owner").
		Preload("Map").
		Order("spaces.updated_at DESC").
		Find(&spaces).Error
	return spaces, err
}

func (r *Repository) UpsertMember(ctx context.Context, spaceID, userID uint64, role string) error {
	now := time.Now().UTC()
	m := SpaceMember{
		SpaceID:    spaceID,
		UserID:     userID,
		Role:       role,
		LastSeenAt: now,
		JoinedAt:   now,
	}
	return r.db.WithContext(ctx).
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "space_id"}, {Name: "user_id"}},
			DoUpdates: clause.Assignments(map[string]any{"last_seen_at": now}),
		}).
		Create(&m).Error
}

func (r *Repository) ListMembers(ctx context.Context, spaceID uint64) ([]SpaceMember, error) {
	var members []SpaceMember
	err := r.db.WithContext(ctx).
		Preload("User").
		Where("space_id = ?", spaceID).
		Order("joined_at ASC").
		Find(&members).Error
	return members, err
}

func (r *Repository) IsMember(ctx context.Context, spaceID, userID uint64) (bool, error) {
	var count int64
	err := r.db.WithContext(ctx).
		Model(&SpaceMember{}).
		Where("space_id = ? AND user_id = ?", spaceID, userID).
		Count(&count).Error
	return count > 0, err
}

func (r *Repository) GetWhiteboard(ctx context.Context, spaceID uint64, objectUUID string) (*WhiteboardState, error) {
	var wb WhiteboardState
	err := r.db.WithContext(ctx).
		Where("space_id = ? AND object_uuid = ?", spaceID, objectUUID).
		First(&wb).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, nil
		}
		return nil, err
	}
	return &wb, nil
}

func (r *Repository) SaveWhiteboard(ctx context.Context, spaceID uint64, objectUUID string, elements []byte) (*WhiteboardState, error) {
	now := time.Now().UTC()
	wb := &WhiteboardState{
		SpaceID:      spaceID,
		ObjectUUID:   objectUUID,
		ElementsJSON: datatypes.JSON(elements),
		UpdatedAt:    now,
	}
	err := r.db.WithContext(ctx).
		Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "space_id"}, {Name: "object_uuid"}},
			DoUpdates: clause.Assignments(map[string]any{"elements_json": datatypes.JSON(elements), "updated_at": now}),
		}).
		Create(wb).Error
	if err != nil {
		return nil, err
	}
	return wb, nil
}

func (r *Repository) RebindWhiteboardObjectUUID(ctx context.Context, spaceID uint64, oldUUID, newUUID string) error {
	if oldUUID == "" || newUUID == "" || oldUUID == newUUID {
		return nil
	}
	return r.db.WithContext(ctx).
		Model(&WhiteboardState{}).
		Where("space_id = ? AND object_uuid = ?", spaceID, oldUUID).
		Update("object_uuid", newUUID).Error
}
