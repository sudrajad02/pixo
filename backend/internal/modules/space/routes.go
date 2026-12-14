package space

import "github.com/gin-gonic/gin"

func RegisterRoutes(protected *gin.RouterGroup, h *Handler) {
	spaces := protected.Group("/spaces")
	spaces.GET("", h.List)
	spaces.POST("", h.Create)
	spaces.POST("/join-by-code", h.JoinByCode)
	spaces.GET("/:slug", h.GetBySlug)
	spaces.PATCH("/:slug", h.Update)
	spaces.DELETE("/:slug", h.Delete)

	// In-app object placement editor (owner only)
	spaces.POST("/:slug/objects", h.CreateObject)
	spaces.PATCH("/:slug/objects/:objectUuid", h.UpdateObject)
	spaces.DELETE("/:slug/objects/:objectUuid", h.DeleteObject)

	// Persistent collaborative whiteboard state (space members)
	spaces.GET("/:slug/whiteboards/:objectUuid", h.GetWhiteboard)
	spaces.PUT("/:slug/whiteboards/:objectUuid", h.SaveWhiteboard)
}
