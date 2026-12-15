package user

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"pixo/backend/internal/platform/storage"
)

const MaxAvatarUploadBytes = 2 * 1024 * 1024

var (
	ErrUserNotFound     = errors.New("user not found")
	ErrInvalidAvatarKey = errors.New("invalid avatar key")
)

// ProfileNotifier decouples user service from realtime.Hub to avoid package cycles.
type ProfileNotifier interface {
	BroadcastUserProfile(userUUID, name, avatarKey, avatarURL, status, statusText string)
}

type Service struct {
	repo     *Repository
	storage  storage.StorageProvider
	notifier ProfileNotifier
}

func NewService(repo *Repository, store storage.StorageProvider) *Service {
	return &Service{repo: repo, storage: store}
}

func (s *Service) SetProfileNotifier(n ProfileNotifier) {
	s.notifier = n
}

func (s *Service) GetMe(ctx context.Context, userID uint64) (UserDTO, error) {
	u, err := s.repo.FindByID(ctx, userID)
	if err != nil {
		return UserDTO{}, ErrUserNotFound
	}
	return ToDTO(u), nil
}

func (s *Service) UpdateProfile(ctx context.Context, userID uint64, req UpdateProfileRequest) (UserDTO, error) {
	u, err := s.repo.FindByID(ctx, userID)
	if err != nil {
		return UserDTO{}, ErrUserNotFound
	}

	if req.Name != nil {
		trimmed := strings.TrimSpace(*req.Name)
		if len(trimmed) < 2 {
			return UserDTO{}, fmt.Errorf("name must be at least 2 characters")
		}
		u.Name = trimmed
	}
	if req.AvatarKey != nil {
		key := strings.TrimSpace(*req.AvatarKey)
		if !AllowedAvatarKeys[key] {
			return UserDTO{}, ErrInvalidAvatarKey
		}
		u.AvatarKey = key
	}
	if req.Status != nil {
		u.Status = *req.Status
	}
	if req.StatusText != nil {
		u.StatusText = strings.TrimSpace(*req.StatusText)
	}

	if err := s.repo.Save(ctx, u); err != nil {
		return UserDTO{}, err
	}
	dto := ToDTO(u)
	if s.notifier != nil {
		s.notifier.BroadcastUserProfile(dto.ID, dto.Name, dto.AvatarKey, dto.AvatarURL, dto.Status, dto.StatusText)
	}
	return dto, nil
}

func (s *Service) UploadAvatar(ctx context.Context, userID uint64, data []byte) (UserDTO, error) {
	u, err := s.repo.FindByID(ctx, userID)
	if err != nil {
		return UserDTO{}, ErrUserNotFound
	}
	ext, err := storage.ValidateImageBytes(data, MaxAvatarUploadBytes)
	if err != nil {
		return UserDTO{}, err
	}

	relPath := fmt.Sprintf("avatars/%s%s", u.UUID.String(), ext)
	url, err := s.storage.Save(ctx, relPath, data)
	if err != nil {
		return UserDTO{}, err
	}

	u.AvatarURL = fmt.Sprintf("%s?v=%d", url, time.Now().UnixMilli())
	if err := s.repo.Save(ctx, u); err != nil {
		return UserDTO{}, err
	}
	dto := ToDTO(u)
	if s.notifier != nil {
		s.notifier.BroadcastUserProfile(dto.ID, dto.Name, dto.AvatarKey, dto.AvatarURL, dto.Status, dto.StatusText)
	}
	return dto, nil
}
