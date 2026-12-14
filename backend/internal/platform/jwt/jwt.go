package jwt

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"

	jwtv5 "github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
)

var (
	ErrInvalidToken = errors.New("invalid or expired token")
)

type AccessClaims struct {
	jwtv5.RegisteredClaims
}

type Manager struct {
	accessSecret []byte
	accessTTL    time.Duration
}

func NewManager(accessSecret string, accessTTL time.Duration) *Manager {
	return &Manager{
		accessSecret: []byte(accessSecret),
		accessTTL:    accessTTL,
	}
}

func (m *Manager) SignAccessToken(userUUID string) (string, int64, error) {
	now := time.Now().UTC()
	exp := now.Add(m.accessTTL)

	claims := AccessClaims{
		RegisteredClaims: jwtv5.RegisteredClaims{
			Subject:   userUUID,
			IssuedAt:  jwtv5.NewNumericDate(now),
			ExpiresAt: jwtv5.NewNumericDate(exp),
			ID:        uuid.NewString(),
		},
	}
	token := jwtv5.NewWithClaims(jwtv5.SigningMethodHS256, claims)
	signed, err := token.SignedString(m.accessSecret)
	if err != nil {
		return "", 0, fmt.Errorf("sign access token: %w", err)
	}
	return signed, int64(m.accessTTL.Seconds()), nil
}

func (m *Manager) VerifyAccessToken(tokenStr string) (string, error) {
	parsed, err := jwtv5.ParseWithClaims(tokenStr, &AccessClaims{}, func(token *jwtv5.Token) (any, error) {
		if _, ok := token.Method.(*jwtv5.SigningMethodHMAC); !ok {
			return nil, ErrInvalidToken
		}
		return m.accessSecret, nil
	})
	if err != nil || !parsed.Valid {
		return "", ErrInvalidToken
	}

	claims, ok := parsed.Claims.(*AccessClaims)
	if !ok || claims.Subject == "" {
		return "", ErrInvalidToken
	}
	if _, err := uuid.Parse(claims.Subject); err != nil {
		return "", ErrInvalidToken
	}
	return claims.Subject, nil
}

func GenerateOpaqueToken(numBytes int) (string, error) {
	buf := make([]byte, numBytes)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("generate random token: %w", err)
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func HashToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

type wsTicketEntry struct {
	UserID    uint64
	UserUUID  string
	ExpiresAt time.Time
}

// WSTicketStore manages single-use short-lived WebSocket handshake tickets (30s TTL).
type WSTicketStore struct {
	mu      sync.Mutex
	tickets map[string]wsTicketEntry
	ttl     time.Duration
}

func NewWSTicketStore(ttl time.Duration) *WSTicketStore {
	if ttl <= 0 {
		ttl = 30 * time.Second
	}
	return &WSTicketStore{
		tickets: make(map[string]wsTicketEntry),
		ttl:     ttl,
	}
}

func (s *WSTicketStore) Issue(userID uint64, userUUID string) (string, error) {
	raw, err := GenerateOpaqueToken(32)
	if err != nil {
		return "", err
	}
	now := time.Now().UTC()

	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneLocked(now)
	s.tickets[raw] = wsTicketEntry{
		UserID:    userID,
		UserUUID:  userUUID,
		ExpiresAt: now.Add(s.ttl),
	}
	return raw, nil
}

func (s *WSTicketStore) Consume(ticket string) (uint64, string, bool) {
	if ticket == "" {
		return 0, "", false
	}
	now := time.Now().UTC()

	s.mu.Lock()
	defer s.mu.Unlock()
	s.pruneLocked(now)

	entry, exists := s.tickets[ticket]
	if !exists {
		return 0, "", false
	}
	delete(s.tickets, ticket)
	if now.After(entry.ExpiresAt) {
		return 0, "", false
	}
	return entry.UserID, entry.UserUUID, true
}

func (s *WSTicketStore) pruneLocked(now time.Time) {
	for k, v := range s.tickets {
		if now.After(v.ExpiresAt) {
			delete(s.tickets, k)
		}
	}
}
