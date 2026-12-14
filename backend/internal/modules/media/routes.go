package media

import "github.com/gin-gonic/gin"

func RegisterRoutes(protected *gin.RouterGroup, h *Handler) {
	spaces := protected.Group("/spaces")
	spaces.POST("/:slug/media-token", h.CreateMediaToken)
}
