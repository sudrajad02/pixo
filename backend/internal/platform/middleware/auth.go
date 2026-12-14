package middleware

import (
	"context"
	"net/http"
	"strings"

	"pixo/backend/internal/platform/jwt"
	"pixo/backend/internal/platform/response"

	"github.com/gin-gonic/gin"
)

const (
	ContextUserIDKey   = "userID"
	ContextUserUUIDKey = "userUUID"
)

// UserResolver resolves a public user UUID into the internal uint64 primary key.
type UserResolver func(ctx context.Context, userUUID string) (uint64, error)

func RequireAuth(jwtMgr *jwt.Manager, resolveUser UserResolver) gin.HandlerFunc {
	return func(c *gin.Context) {
		header := c.GetHeader("Authorization")
		if header == "" || !strings.HasPrefix(header, "Bearer ") {
			response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "missing or invalid authorization header")
			return
		}

		tokenStr := strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
		if tokenStr == "" {
			response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "empty bearer token")
			return
		}

		userUUID, err := jwtMgr.VerifyAccessToken(tokenStr)
		if err != nil {
			response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "invalid or expired access token")
			return
		}

		userID, err := resolveUser(c.Request.Context(), userUUID)
		if err != nil || userID == 0 {
			response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "user account not found")
			return
		}

		c.Set(ContextUserIDKey, userID)
		c.Set(ContextUserUUIDKey, userUUID)
		c.Next()
	}
}

func MustUserID(c *gin.Context) uint64 {
	v, ok := c.Get(ContextUserIDKey)
	if !ok {
		return 0
	}
	id, _ := v.(uint64)
	return id
}

func MustUserUUID(c *gin.Context) string {
	v, ok := c.Get(ContextUserUUIDKey)
	if !ok {
		return ""
	}
	u, _ := v.(string)
	return u
}
