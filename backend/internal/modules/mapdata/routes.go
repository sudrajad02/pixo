package mapdata

import "github.com/gin-gonic/gin"

func RegisterRoutes(protected *gin.RouterGroup, h *Handler) {
	maps := protected.Group("/maps")
	maps.GET("/templates", h.ListTemplates)
	maps.GET("/:uuid", h.GetByUUID)
	maps.POST("/custom", h.UploadCustom)
}
