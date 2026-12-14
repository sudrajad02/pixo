package chat

import (
	"context"
	"errors"
	"strings"

	"pixo/backend/internal/modules/user"
)

type SpaceResolver interface {
	ResolveSpaceIDBySlug(ctx context.Context, slug string) (uint64, error)
}

type Service struct {
	repo          *Repository
	spaceResolver SpaceResolver
}

func NewService(repo *Repository, spaceResolver SpaceResolver) *Service {
	return &Service{repo: repo, spaceResolver: spaceResolver}
}

func (s *Service) SaveGlobalMessage(ctx context.Context, spaceID, senderID uint64, senderUUID, senderName, content string) (MessageDTO, error) {
	trimmed := strings.TrimSpace(content)
	if trimmed == "" {
		return MessageDTO{}, errors.New("message content cannot be empty")
	}
	if len(trimmed) > 2000 {
		trimmed = trimmed[:2000]
	}

	msg := &Message{
		SpaceID:  spaceID,
		SenderID: senderID,
		Scope:    ScopeGlobal,
		Content:  trimmed,
	}
	if err := s.repo.Create(ctx, msg); err != nil {
		return MessageDTO{}, err
	}

	return MessageDTO{
		ID:         msg.UUID.String(),
		SenderUUID: senderUUID,
		SenderName: senderName,
		Scope:      ScopeGlobal,
		Content:    msg.Content,
		CreatedAt:  msg.CreatedAt,
	}, nil
}

func (s *Service) ListGlobalHistory(ctx context.Context, slug string, limit int, beforeUUID string) ([]MessageDTO, error) {
	spaceID, err := s.spaceResolver.ResolveSpaceIDBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	msgs, err := s.repo.ListGlobalBySpace(ctx, spaceID, limit, beforeUUID)
	if err != nil {
		return nil, err
	}
	out := make([]MessageDTO, 0, len(msgs))
	for i := range msgs {
		if msgs[i].Sender.UUID.String() == "" {
			msgs[i].Sender = user.User{}
		}
		out = append(out, ToDTO(&msgs[i]))
	}
	return out, nil
}
