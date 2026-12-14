package auth

import (
	"errors"
	"net/http"
	"time"

	"pixo/backend/internal/platform/middleware"
	"pixo/backend/internal/platform/response"

	"github.com/gin-gonic/gin"
)

const RefreshCookieName = "pixo_refresh_token"

type Handler struct {
	service    *Service
	refreshTTL time.Duration
	isProd     bool
}

func NewHandler(service *Service, refreshTTL time.Duration, isProd bool) *Handler {
	return &Handler{
		service:    service,
		refreshTTL: refreshTTL,
		isProd:     isProd,
	}
}

func (h *Handler) Register(c *gin.Context) {
	var req RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid registration fields", err.Error())
		return
	}

	resp, rawRefresh, err := h.service.Register(c.Request.Context(), req)
	if err != nil {
		if errors.Is(err, ErrEmailExists) {
			response.Error(c, http.StatusConflict, "EMAIL_EXISTS", err.Error())
			return
		}
		response.Error(c, http.StatusInternalServerError, "REGISTER_FAILED", "failed to register account")
		return
	}

	h.setRefreshCookie(c, rawRefresh)
	response.Created(c, resp)
}

func (h *Handler) Login(c *gin.Context) {
	var req LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid login payload", err.Error())
		return
	}

	resp, rawRefresh, err := h.service.Login(c.Request.Context(), req)
	if err != nil {
		if errors.Is(err, ErrInvalidCredentials) {
			response.Error(c, http.StatusUnauthorized, "INVALID_CREDENTIALS", err.Error())
			return
		}
		response.Error(c, http.StatusInternalServerError, "LOGIN_FAILED", "failed to login")
		return
	}

	h.setRefreshCookie(c, rawRefresh)
	response.OK(c, resp)
}

func (h *Handler) Refresh(c *gin.Context) {
	rawRefresh, err := c.Cookie(RefreshCookieName)
	if err != nil || rawRefresh == "" {
		response.Error(c, http.StatusUnauthorized, "MISSING_REFRESH_TOKEN", "refresh cookie is missing")
		return
	}

	resp, newRefresh, err := h.service.Refresh(c.Request.Context(), rawRefresh)
	if err != nil {
		h.clearRefreshCookie(c)
		response.Error(c, http.StatusUnauthorized, "INVALID_REFRESH_TOKEN", err.Error())
		return
	}

	h.setRefreshCookie(c, newRefresh)
	response.OK(c, resp)
}

func (h *Handler) Logout(c *gin.Context) {
	rawRefresh, _ := c.Cookie(RefreshCookieName)
	_ = h.service.Logout(c.Request.Context(), rawRefresh)
	h.clearRefreshCookie(c)
	response.OK(c, gin.H{"logged_out": true})
}

func (h *Handler) IssueWSTicket(c *gin.Context) {
	userID := middleware.MustUserID(c)
	userUUID := middleware.MustUserUUID(c)

	resp, err := h.service.IssueWSTicket(userID, userUUID)
	if err != nil {
		response.Error(c, http.StatusInternalServerError, "TICKET_FAILED", "failed to issue websocket ticket")
		return
	}
	response.OK(c, resp)
}

func (h *Handler) setRefreshCookie(c *gin.Context, rawRefresh string) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(
		RefreshCookieName,
		rawRefresh,
		int(h.refreshTTL.Seconds()),
		"/api/v1/auth",
		"",
		h.isProd,
		true,
	)
}

func (h *Handler) clearRefreshCookie(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(
		RefreshCookieName,
		"",
		-1,
		"/api/v1/auth",
		"",
		h.isProd,
		true,
	)
}
