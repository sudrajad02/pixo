package media

import (
	"context"

	"pixo/backend/internal/modules/space"
	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/livekit"
)

type Service struct {
	lk       *livekit.TokenService
	spaceSvc *space.Service
	userRepo *user.Repository
}

func NewService(lk *livekit.TokenService, spaceSvc *space.Service, userRepo *user.Repository) *Service {
	return &Service{
		lk:       lk,
		spaceSvc: spaceSvc,
		userRepo: userRepo,
	}
}

func (s *Service) IssueSpaceMediaToken(ctx context.Context, slug string, userID uint64) (MediaTokenResponse, error) {
	u, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		return MediaTokenResponse{}, err
	}
	sp, err := s.spaceSvc.EnsureUserAccessBySlug(ctx, slug, userID)
	if err != nil {
		return MediaTokenResponse{}, err
	}

	roomName := sp.UUID.String()
	identity := u.UUID.String()
	token, url, err := s.lk.CreateRoomToken(roomName, identity, u.Name)
	if err != nil {
		return MediaTokenResponse{}, err
	}

	return MediaTokenResponse{
		Token:    token,
		URL:      url,
		RoomName: roomName,
		Identity: identity,
	}, nil
}
