package media

import (
	"errors"
	"net/http"

	"pixo/backend/internal/modules/space"
	"pixo/backend/internal/platform/livekit"
	"pixo/backend/internal/platform/middleware"
	"pixo/backend/internal/platform/response"

	"github.com/gin-gonic/gin"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) CreateMediaToken(c *gin.Context) {
	resp, err := h.service.IssueSpaceMediaToken(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c))
	if err != nil {
		switch {
		case errors.Is(err, space.ErrSpaceNotFound):
			response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", err.Error())
		case errors.Is(err, livekit.ErrNotConfigured):
			response.Error(c, http.StatusServiceUnavailable, "LIVEKIT_NOT_CONFIGURED", "LiveKit media server credentials are not configured on the backend")
		default:
			response.Error(c, http.StatusInternalServerError, "MEDIA_TOKEN_FAILED", "failed to issue LiveKit token")
		}
		return
	}
	response.OK(c, resp)
}
