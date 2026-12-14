package auth

import (
	"context"
	"errors"
	"strings"
	"time"

	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/jwt"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

const BcryptCost = 12

var (
	ErrEmailExists        = errors.New("email is already registered")
	ErrInvalidCredentials = errors.New("invalid email or password")
	ErrInvalidRefresh     = errors.New("invalid or expired refresh token")
)

type Service struct {
	authRepo    *Repository
	userRepo    *user.Repository
	jwtMgr      *jwt.Manager
	ticketStore *jwt.WSTicketStore
	refreshTTL  time.Duration
}

func NewService(
	authRepo *Repository,
	userRepo *user.Repository,
	jwtMgr *jwt.Manager,
	ticketStore *jwt.WSTicketStore,
	refreshTTL time.Duration,
) *Service {
	return &Service{
		authRepo:    authRepo,
		userRepo:    userRepo,
		jwtMgr:      jwtMgr,
		ticketStore: ticketStore,
		refreshTTL:  refreshTTL,
	}
}

func (s *Service) Register(ctx context.Context, req RegisterRequest) (AuthResponse, string, error) {
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if _, err := s.userRepo.FindByEmail(ctx, email); err == nil {
		return AuthResponse{}, "", ErrEmailExists
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		return AuthResponse{}, "", err
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), BcryptCost)
	if err != nil {
		return AuthResponse{}, "", err
	}

	u := &user.User{
		Name:         strings.TrimSpace(req.Name),
		Email:        email,
		PasswordHash: string(hash),
		AvatarKey:    "avatar_alex",
		Status:       user.StatusAvailable,
	}
	if err := s.userRepo.Create(ctx, u); err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "unique") || strings.Contains(strings.ToLower(err.Error()), "duplicate") {
			return AuthResponse{}, "", ErrEmailExists
		}
		return AuthResponse{}, "", err
	}

	return s.issueSession(ctx, u)
}

func (s *Service) Login(ctx context.Context, req LoginRequest) (AuthResponse, string, error) {
	u, err := s.userRepo.FindByEmail(ctx, req.Email)
	if err != nil {
		return AuthResponse{}, "", ErrInvalidCredentials
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.PasswordHash), []byte(req.Password)); err != nil {
		return AuthResponse{}, "", ErrInvalidCredentials
	}
	return s.issueSession(ctx, u)
}

func (s *Service) Refresh(ctx context.Context, rawRefreshToken string) (AuthResponse, string, error) {
	if strings.TrimSpace(rawRefreshToken) == "" {
		return AuthResponse{}, "", ErrInvalidRefresh
	}
	tokenHash := jwt.HashToken(rawRefreshToken)
	rt, err := s.authRepo.FindActiveRefreshToken(ctx, tokenHash)
	if err != nil {
		return AuthResponse{}, "", ErrInvalidRefresh
	}
	if err := s.authRepo.RevokeByID(ctx, rt.ID); err != nil {
		return AuthResponse{}, "", err
	}

	u, err := s.userRepo.FindByID(ctx, rt.UserID)
	if err != nil {
		return AuthResponse{}, "", ErrInvalidRefresh
	}
	return s.issueSession(ctx, u)
}

func (s *Service) Logout(ctx context.Context, rawRefreshToken string) error {
	if strings.TrimSpace(rawRefreshToken) == "" {
		return nil
	}
	return s.authRepo.RevokeByHash(ctx, jwt.HashToken(rawRefreshToken))
}

func (s *Service) IssueWSTicket(userID uint64, userUUID string) (WSTicketResponse, error) {
	ticket, err := s.ticketStore.Issue(userID, userUUID)
	if err != nil {
		return WSTicketResponse{}, err
	}
	return WSTicketResponse{
		Ticket:    ticket,
		ExpiresIn: 30,
	}, nil
}

func (s *Service) issueSession(ctx context.Context, u *user.User) (AuthResponse, string, error) {
	accessToken, expiresIn, err := s.jwtMgr.SignAccessToken(u.UUID.String())
	if err != nil {
		return AuthResponse{}, "", err
	}
	rawRefresh, err := jwt.GenerateOpaqueToken(32)
	if err != nil {
		return AuthResponse{}, "", err
	}

	rt := &RefreshToken{
		UserID:    u.ID,
		TokenHash: jwt.HashToken(rawRefresh),
		ExpiresAt: time.Now().UTC().Add(s.refreshTTL),
	}
	if err := s.authRepo.CreateRefreshToken(ctx, rt); err != nil {
		return AuthResponse{}, "", err
	}

	return AuthResponse{
		AccessToken: accessToken,
		ExpiresIn:   expiresIn,
		User:        user.ToDTO(u),
	}, rawRefresh, nil
}
