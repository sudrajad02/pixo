package realtime

import "github.com/gin-gonic/gin"

func RegisterRoutes(router *gin.Engine, h *Handler) {
	router.GET("/ws/spaces/:slug", h.ConnectSpace)
}
