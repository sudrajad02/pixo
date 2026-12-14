package chat

import "github.com/gin-gonic/gin"

func RegisterRoutes(protected *gin.RouterGroup, h *Handler) {
	spaces := protected.Group("/spaces")
	spaces.GET("/:slug/messages", h.ListMessages)
}
