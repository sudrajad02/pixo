package mapdata

import (
	"errors"
	"io"
	"net/http"
	"strings"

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

func (h *Handler) ListTemplates(c *gin.Context) {
	includeCustom := strings.EqualFold(c.Query("include_custom"), "true")
	list, err := h.service.ListTemplates(c.Request.Context(), middleware.MustUserID(c), includeCustom)
	if err != nil {
		response.Error(c, http.StatusInternalServerError, "MAPS_LIST_FAILED", "failed to fetch maps")
		return
	}
	response.OK(c, list)
}

func (h *Handler) GetByUUID(c *gin.Context) {
	mapUUID := c.Param("uuid")
	dto, err := h.service.GetDetailByUUID(c.Request.Context(), mapUUID)
	if err != nil {
		if errors.Is(err, ErrMapNotFound) {
			response.Error(c, http.StatusNotFound, "MAP_NOT_FOUND", "map not found")
			return
		}
		response.Error(c, http.StatusInternalServerError, "MAP_FETCH_FAILED", "failed to fetch map")
		return
	}
	response.OK(c, dto)
}

func (h *Handler) UploadCustom(c *gin.Context) {
	name := strings.TrimSpace(c.PostForm("name"))
	if len(name) < 2 {
		response.Error(c, http.StatusBadRequest, "VALIDATION_ERROR", "map name (min 2 chars) is required")
		return
	}
	description := strings.TrimSpace(c.PostForm("description"))

	tilemapFile, err := c.FormFile("tilemap")
	if err != nil {
		response.Error(c, http.StatusBadRequest, "MISSING_TILEMAP", "tilemap JSON file is required")
		return
	}
	if tilemapFile.Size > 8*1024*1024 {
		response.Error(c, http.StatusBadRequest, "FILE_TOO_LARGE", "tilemap JSON exceeds 8MB")
		return
	}
	tmSrc, err := tilemapFile.Open()
	if err != nil {
		response.Error(c, http.StatusBadRequest, "FILE_READ_ERROR", "cannot open tilemap file")
		return
	}
	defer tmSrc.Close()
	tilemapRaw, err := io.ReadAll(io.LimitReader(tmSrc, 8*1024*1024+1))
	if err != nil {
		response.Error(c, http.StatusBadRequest, "FILE_READ_ERROR", "cannot read tilemap file")
		return
	}

	form, err := c.MultipartForm()
	if err != nil {
		response.Error(c, http.StatusBadRequest, "INVALID_FORM", "invalid multipart form")
		return
	}

	var tilesets []TilesetFile
	for _, fh := range form.File["tilesets"] {
		if fh.Size > 10*1024*1024 {
			response.Error(c, http.StatusBadRequest, "FILE_TOO_LARGE", "tileset image exceeds 10MB")
			return
		}
		f, err := fh.Open()
		if err != nil {
			continue
		}
		data, err := io.ReadAll(io.LimitReader(f, 10*1024*1024+1))
		f.Close()
		if err == nil {
			tilesets = append(tilesets, TilesetFile{Filename: fh.Filename, Data: data})
		}
	}

	var thumbData []byte
	if thumbs := form.File["thumbnail"]; len(thumbs) > 0 {
		if f, err := thumbs[0].Open(); err == nil {
			thumbData, _ = io.ReadAll(io.LimitReader(f, 4*1024*1024+1))
			f.Close()
		}
	}

	dto, err := h.service.UploadCustomMap(c.Request.Context(), CreateCustomMapInput{
		OwnerID:     middleware.MustUserID(c),
		Name:        name,
		Description: description,
		TilemapRaw:  tilemapRaw,
		Tilesets:    tilesets,
		Thumbnail:   thumbData,
	})
	if err != nil {
		switch {
		case errors.Is(err, ErrInvalidTiledJSON):
			response.Error(c, http.StatusBadRequest, "INVALID_TILED_MAP", err.Error())
		case errors.Is(err, storage.ErrUnsupportedType), errors.Is(err, storage.ErrFileTooLarge):
			response.Error(c, http.StatusBadRequest, "INVALID_IMAGE", err.Error())
		default:
			response.Error(c, http.StatusBadRequest, "CUSTOM_MAP_FAILED", err.Error())
		}
		return
	}

	response.Created(c, dto)
}
