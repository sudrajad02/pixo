package livekit

import (
	"errors"
	"fmt"
	"time"

	lkauth "github.com/livekit/protocol/auth"
)

var ErrNotConfigured = errors.New("livekit media server is not configured")

type TokenService struct {
	url       string
	apiKey    string
	apiSecret string
}

func NewTokenService(url, apiKey, apiSecret string) *TokenService {
	return &TokenService{
		url:       url,
		apiKey:    apiKey,
		apiSecret: apiSecret,
	}
}

func (s *TokenService) IsConfigured() bool {
	return s.url != "" && s.apiKey != "" && s.apiSecret != ""
}

func (s *TokenService) URL() string {
	return s.url
}

func (s *TokenService) CreateRoomToken(roomName, identity, displayName string) (string, string, error) {
	if !s.IsConfigured() {
		return "", "", ErrNotConfigured
	}

	canPublish := true
	canSubscribe := true
	canPublishData := true

	at := lkauth.NewAccessToken(s.apiKey, s.apiSecret)
	at.SetVideoGrant(&lkauth.VideoGrant{
		RoomJoin:       true,
		Room:           roomName,
		CanPublish:     &canPublish,
		CanSubscribe:   &canSubscribe,
		CanPublishData: &canPublishData,
	})
	at.SetIdentity(identity)
	at.SetName(displayName)
	at.SetValidFor(2 * time.Hour)

	jwtToken, err := at.ToJWT()
	if err != nil {
		return "", "", fmt.Errorf("sign livekit token: %w", err)
	}
	return jwtToken, s.url, nil
}
