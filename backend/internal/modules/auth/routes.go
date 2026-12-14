package auth

import "github.com/gin-gonic/gin"

func RegisterPublicRoutes(public *gin.RouterGroup, h *Handler) {
	group := public.Group("/auth")
	group.POST("/register", h.Register)
	group.POST("/login", h.Login)
	group.POST("/refresh", h.Refresh)
}

func RegisterProtectedRoutes(protected *gin.RouterGroup, h *Handler) {
	group := protected.Group("/auth")
	group.POST("/logout", h.Logout)
	group.POST("/ws-ticket", h.IssueWSTicket)
}
