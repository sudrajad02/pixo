package user

import "github.com/gin-gonic/gin"

func RegisterRoutes(protected *gin.RouterGroup, h *Handler) {
	users := protected.Group("/users")
	users.GET("/me", h.GetMe)
	users.PATCH("/me", h.UpdateProfile)
	users.POST("/me/avatar", h.UploadAvatar)
}
