package space

import (
	"errors"
	"net/http"

	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/platform/middleware"
	"pixo/backend/internal/platform/response"

	"github.com/gin-gonic/gin"
)

type Handler struct {
	service *Service
}

func NewHandler(service *Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) List(c *gin.Context) {
	spaces, err := h.service.ListForUser(c.Request.Context(), middleware.MustUserID(c))
	if err != nil {
		response.Error(c, http.StatusInternalServerError, "SPACE_LIST_FAILED", "failed to list spaces")
		return
	}
	response.OK(c, spaces)
}

func (h *Handler) Create(c *gin.Context) {
	var req CreateSpaceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid space payload", err.Error())
		return
	}

	dto, err := h.service.Create(c.Request.Context(), middleware.MustUserID(c), req)
	if err != nil {
		if errors.Is(err, mapdata.ErrMapNotFound) {
			response.Error(c, http.StatusNotFound, "MAP_NOT_FOUND", "selected map does not exist")
			return
		}
		if errors.Is(err, ErrForbidden) {
			response.Error(c, http.StatusForbidden, "FORBIDDEN", err.Error())
			return
		}
		response.Error(c, http.StatusInternalServerError, "SPACE_CREATE_FAILED", "failed to create space")
		return
	}
	response.Created(c, dto)
}

func (h *Handler) GetBySlug(c *gin.Context) {
	slug := c.Param("slug")
	detail, err := h.service.GetDetailBySlug(c.Request.Context(), slug, middleware.MustUserID(c))
	if err != nil {
		if errors.Is(err, ErrSpaceNotFound) {
			response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", err.Error())
			return
		}
		response.Error(c, http.StatusInternalServerError, "SPACE_FETCH_FAILED", "failed to load space")
		return
	}
	response.OK(c, detail)
}

func (h *Handler) JoinByCode(c *gin.Context) {
	var req JoinByCodeRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invite code is required", err.Error())
		return
	}
	dto, err := h.service.JoinByCode(c.Request.Context(), middleware.MustUserID(c), req.InviteCode)
	if err != nil {
		if errors.Is(err, ErrInvalidInvite) {
			response.Error(c, http.StatusNotFound, "INVALID_INVITE_CODE", err.Error())
			return
		}
		response.Error(c, http.StatusInternalServerError, "JOIN_FAILED", "failed to join space")
		return
	}
	response.OK(c, dto)
}

func (h *Handler) Update(c *gin.Context) {
	var req UpdateSpaceRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid space update payload", err.Error())
		return
	}
	dto, err := h.service.Update(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), req)
	if err != nil {
		switch {
		case errors.Is(err, ErrSpaceNotFound):
			response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", err.Error())
		case errors.Is(err, ErrForbidden):
			response.Error(c, http.StatusForbidden, "FORBIDDEN", err.Error())
		case errors.Is(err, mapdata.ErrMapNotFound):
			response.Error(c, http.StatusNotFound, "MAP_NOT_FOUND", err.Error())
		default:
			response.Error(c, http.StatusInternalServerError, "SPACE_UPDATE_FAILED", "failed to update space")
		}
		return
	}
	response.OK(c, dto)
}

func (h *Handler) Delete(c *gin.Context) {
	err := h.service.Delete(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c))
	if err != nil {
		switch {
		case errors.Is(err, ErrSpaceNotFound):
			response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", err.Error())
		case errors.Is(err, ErrForbidden):
			response.Error(c, http.StatusForbidden, "FORBIDDEN", err.Error())
		default:
			response.Error(c, http.StatusInternalServerError, "SPACE_DELETE_FAILED", "failed to delete space")
		}
		return
	}
	response.OK(c, gin.H{"deleted": true})
}

func (h *Handler) CreateObject(c *gin.Context) {
	var req CreateObjectRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid map object payload", err.Error())
		return
	}
	dto, err := h.service.CreateObject(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), req)
	if err != nil {
		h.handleObjectError(c, err)
		return
	}
	response.Created(c, dto)
}

func (h *Handler) UpdateObject(c *gin.Context) {
	var req UpdateObjectRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid map object update", err.Error())
		return
	}
	dto, err := h.service.UpdateObject(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), c.Param("objectUuid"), req)
	if err != nil {
		h.handleObjectError(c, err)
		return
	}
	response.OK(c, dto)
}

func (h *Handler) DeleteObject(c *gin.Context) {
	err := h.service.DeleteObject(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), c.Param("objectUuid"))
	if err != nil {
		h.handleObjectError(c, err)
		return
	}
	response.OK(c, gin.H{"deleted": true})
}

func (h *Handler) GetWhiteboard(c *gin.Context) {
	dto, err := h.service.GetWhiteboard(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), c.Param("objectUuid"))
	if err != nil {
		h.handleObjectError(c, err)
		return
	}
	response.OK(c, dto)
}

func (h *Handler) SaveWhiteboard(c *gin.Context) {
	var req SaveWhiteboardRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "invalid whiteboard payload", err.Error())
		return
	}
	dto, err := h.service.SaveWhiteboard(c.Request.Context(), c.Param("slug"), middleware.MustUserID(c), c.Param("objectUuid"), req.Elements)
	if err != nil {
		h.handleObjectError(c, err)
		return
	}
	response.OK(c, dto)
}

func (h *Handler) handleObjectError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, ErrSpaceNotFound):
		response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", err.Error())
	case errors.Is(err, ErrForbidden):
		response.Error(c, http.StatusForbidden, "FORBIDDEN", err.Error())
	default:
		response.Error(c, http.StatusBadRequest, "OBJECT_OPERATION_FAILED", err.Error())
	}
}
