package mapdata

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

func (r *Repository) ListTemplates(ctx context.Context) ([]Map, error) {
	var maps []Map
	err := r.db.WithContext(ctx).
		Where("is_template = ?", true).
		Order("id ASC").
		Find(&maps).Error
	return maps, err
}

func (r *Repository) ListAvailableForUser(ctx context.Context, userID uint64) ([]Map, error) {
	var maps []Map
	err := r.db.WithContext(ctx).
		Where("is_template = ? OR owner_id = ?", true, userID).
		Order("is_template DESC, id DESC").
		Find(&maps).Error
	return maps, err
}

func (r *Repository) FindByUUID(ctx context.Context, mapUUID string) (*Map, error) {
	var m Map
	err := r.db.WithContext(ctx).
		Preload("Objects", func(db *gorm.DB) *gorm.DB {
			return db.Order("id ASC")
		}).
		Where("uuid = ?", mapUUID).
		First(&m).Error
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (r *Repository) FindByID(ctx context.Context, mapID uint64) (*Map, error) {
	var m Map
	err := r.db.WithContext(ctx).
		Preload("Objects", func(db *gorm.DB) *gorm.DB {
			return db.Order("id ASC")
		}).
		First(&m, mapID).Error
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (r *Repository) FindBySlug(ctx context.Context, slug string) (*Map, error) {
	var m Map
	err := r.db.WithContext(ctx).Where("slug = ?", slug).First(&m).Error
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func (r *Repository) Create(ctx context.Context, m *Map) error {
	return r.db.WithContext(ctx).Create(m).Error
}

func (r *Repository) Save(ctx context.Context, m *Map) error {
	return r.db.WithContext(ctx).Save(m).Error
}

func (r *Repository) CreateObject(ctx context.Context, obj *MapObject) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(obj).Error; err != nil {
			return err
		}
		return tx.Model(&Map{}).Where("id = ?", obj.MapID).Update("version", gorm.Expr("version + 1")).Error
	})
}

func (r *Repository) FindObjectByUUID(ctx context.Context, mapID uint64, objectUUID string) (*MapObject, error) {
	var obj MapObject
	if err := r.db.WithContext(ctx).Where("map_id = ? AND uuid = ?", mapID, objectUUID).First(&obj).Error; err != nil {
		return nil, err
	}
	return &obj, nil
}

func (r *Repository) SaveObject(ctx context.Context, obj *MapObject) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Save(obj).Error; err != nil {
			return err
		}
		return tx.Model(&Map{}).Where("id = ?", obj.MapID).Update("version", gorm.Expr("version + 1")).Error
	})
}

func (r *Repository) DeleteObject(ctx context.Context, mapID uint64, objectID uint64) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Delete(&MapObject{}, objectID).Error; err != nil {
			return err
		}
		return tx.Model(&Map{}).Where("id = ?", mapID).Update("version", gorm.Expr("version + 1")).Error
	})
}

func (r *Repository) ListObjectsByMapID(ctx context.Context, mapID uint64) ([]MapObject, error) {
	var objs []MapObject
	err := r.db.WithContext(ctx).Where("map_id = ?", mapID).Order("id ASC").Find(&objs).Error
	return objs, err
}

func (r *Repository) DB() *gorm.DB {
	return r.db
}
