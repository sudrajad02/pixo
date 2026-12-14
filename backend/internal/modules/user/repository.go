package user

import (
	"context"
	"strings"

	"gorm.io/gorm"
)

type Repository struct {
	db *gorm.DB
}

func NewRepository(db *gorm.DB) *Repository {
	return &Repository{db: db}
}

func (r *Repository) Create(ctx context.Context, u *User) error {
	u.Email = strings.ToLower(strings.TrimSpace(u.Email))
	return r.db.WithContext(ctx).Create(u).Error
}

func (r *Repository) Save(ctx context.Context, u *User) error {
	return r.db.WithContext(ctx).Save(u).Error
}

func (r *Repository) FindByID(ctx context.Context, id uint64) (*User, error) {
	var u User
	if err := r.db.WithContext(ctx).First(&u, id).Error; err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *Repository) FindByUUID(ctx context.Context, userUUID string) (*User, error) {
	var u User
	if err := r.db.WithContext(ctx).Where("uuid = ?", userUUID).First(&u).Error; err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *Repository) FindByEmail(ctx context.Context, email string) (*User, error) {
	var u User
	normalized := strings.ToLower(strings.TrimSpace(email))
	if err := r.db.WithContext(ctx).Where("email = ?", normalized).First(&u).Error; err != nil {
		return nil, err
	}
	return &u, nil
}

func (r *Repository) ResolveIDByUUID(ctx context.Context, userUUID string) (uint64, error) {
	var u struct {
		ID uint64
	}
	if err := r.db.WithContext(ctx).Model(&User{}).Select("id").Where("uuid = ?", userUUID).First(&u).Error; err != nil {
		return 0, err
	}
	return u.ID, nil
}
