package chat

import (
	"net/http"
	"strconv"

	"pixo/backend/internal/platform/response"

	"github.com/gin-gonic/gin"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) ListMessages(c *gin.Context) {
	slug := c.Param("slug")
	limit, _ := strconv.Atoi(c.DefaultQuery("limit", "50"))
	before := c.Query("before")

	msgs, err := h.service.ListGlobalHistory(c.Request.Context(), slug, limit, before)
	if err != nil {
		response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", "space not found")
		return
	}
	response.OK(c, msgs)
}
