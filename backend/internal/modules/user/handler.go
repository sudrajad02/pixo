package user

import (
	"errors"
	"io"
	"net/http"

	"pixo/backend/internal/platform/middleware"
	"pixo/backend/internal/platform/response"
	"pixo/backend/internal/platform/storage"

	"github.com/gin-gonic/gin"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) GetMe(c *gin.Context) {
	userID := middleware.MustUserID(c)
	dto, err := h.service.GetMe(c.Request.Context(), userID)
	if err != nil {
		response.Error(c, http.StatusNotFound, "USER_NOT_FOUND", err.Error())
		return
	}
	response.OK(c, dto)
}

func (h *Handler) UpdateProfile(c *gin.Context) {
	var req UpdateProfileRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid profile update payload", err.Error())
		return
	}

	dto, err := h.service.UpdateProfile(c.Request.Context(), middleware.MustUserID(c), req)
	if err != nil {
		if errors.Is(err, ErrInvalidAvatarKey) {
			response.Error(c, http.StatusBadRequest, "INVALID_AVATAR_KEY", err.Error())
			return
		}
		response.Error(c, http.StatusBadRequest, "PROFILE_UPDATE_FAILED", err.Error())
		return
	}
	response.OK(c, dto)
}

func (h *Handler) UploadAvatar(c *gin.Context) {
	file, err := c.FormFile("avatar")
	if err != nil {
		response.Error(c, http.StatusBadRequest, "MISSING_FILE", "avatar file is required")
		return
	}
	if file.Size > MaxAvatarUploadBytes {
		response.Error(c, http.StatusBadRequest, "FILE_TOO_LARGE", "avatar exceeds 2MB limit")
		return
	}

	src, err := file.Open()
	if err != nil {
		response.Error(c, http.StatusBadRequest, "FILE_READ_ERROR", "failed to open uploaded file")
		return
	}
	defer src.Close()

	data, err := io.ReadAll(io.LimitReader(src, MaxAvatarUploadBytes+1))
	if err != nil {
		response.Error(c, http.StatusBadRequest, "FILE_READ_ERROR", "failed to read uploaded file")
		return
	}

	dto, err := h.service.UploadAvatar(c.Request.Context(), middleware.MustUserID(c), data)
	if err != nil {
		switch {
		case errors.Is(err, storage.ErrFileTooLarge):
			response.Error(c, http.StatusBadRequest, "FILE_TOO_LARGE", err.Error())
		case errors.Is(err, storage.ErrUnsupportedType):
			response.Error(c, http.StatusBadRequest, "UNSUPPORTED_FILE_TYPE", "only PNG, JPEG, or WebP images are allowed")
		default:
			response.Error(c, http.StatusInternalServerError, "UPLOAD_FAILED", "failed to save avatar")
		}
		return
	}
	response.OK(c, dto)
}
