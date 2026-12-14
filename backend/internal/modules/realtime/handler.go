package realtime

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"

	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/modules/space"
	"pixo/backend/internal/modules/user"
	"pixo/backend/internal/platform/jwt"
	"pixo/backend/internal/platform/response"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

type Handler struct {
	hub            *Hub
	ticketStore    *jwt.WSTicketStore
	userRepo       *user.Repository
	spaceSvc       *space.Service
	allowedOrigins []string
	logger         *slog.Logger
}

func NewHandler(
	hub *Hub,
	ticketStore *jwt.WSTicketStore,
	userRepo *user.Repository,
	spaceSvc *space.Service,
	allowedOrigins []string,
	logger *slog.Logger,
) *Handler {
	return &Handler{
		hub:            hub,
		ticketStore:    ticketStore,
		userRepo:       userRepo,
		spaceSvc:       spaceSvc,
		allowedOrigins: allowedOrigins,
		logger:         logger,
	}
}

func (h *Handler) ConnectSpace(c *gin.Context) {
	ticket := strings.TrimSpace(c.Query("ticket"))
	userID, userUUID, ok := h.ticketStore.Consume(ticket)
	if !ok {
		response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "missing, invalid, or already used websocket ticket")
		return
	}

	u, err := h.userRepo.FindByID(c.Request.Context(), userID)
	if err != nil || u.UUID.String() != userUUID {
		response.Error(c, http.StatusUnauthorized, "UNAUTHORIZED", "user not found")
		return
	}

	slug := c.Param("slug")
	sp, err := h.spaceSvc.EnsureUserAccessBySlug(c.Request.Context(), slug, userID)
	if err != nil {
		response.Error(c, http.StatusNotFound, "SPACE_NOT_FOUND", "space not found")
		return
	}

	spawnX, spawnY := extractSpawnPoint(sp.Map.TilemapJSON, sp.Map.TileSize)

	var originPatterns []string
	for _, o := range h.allowedOrigins {
		cleaned := strings.TrimPrefix(strings.TrimPrefix(o, "https://"), "http://")
		if cleaned != "" {
			originPatterns = append(originPatterns, cleaned)
		}
	}

	conn, err := websocket.Accept(c.Writer, c.Request, &websocket.AcceptOptions{
		OriginPatterns: originPatterns,
	})
	if err != nil {
		h.logger.Warn("ws_accept_failed", slog.String("error", err.Error()))
		return
	}

	room := h.hub.getOrCreateRoom(
		sp.ID,
		sp.UUID.String(),
		sp.Map.TileSize,
		sp.Map.Version,
		spawnX,
		spawnY,
	)

	client := newClient(room, conn, u.ID, u.UUID.String(), u.Name, u.AvatarKey, u.AvatarURL, u.Status, u.StatusText)

	go client.writePump(c.Request.Context())
	select {
	case room.register <- client:
	case <-room.stopCh:
		_ = conn.Close(websocket.StatusGoingAway, "room closing")
		return
	}

	client.readPump(c.Request.Context())
}

func extractSpawnPoint(raw []byte, tileSize int) (float64, float64) {
	if tileSize <= 0 {
		tileSize = 32
	}
	fallbackX := float64(tileSize * 4)
	fallbackY := float64(tileSize * 4)

	var tm mapdata.TiledMap
	if err := json.Unmarshal(raw, &tm); err != nil {
		return fallbackX, fallbackY
	}
	for _, layer := range tm.Layers {
		if strings.EqualFold(layer.Name, "spawns") && len(layer.Objects) > 0 {
			obj := layer.Objects[0]
			return obj.X + float64(tileSize)/2, obj.Y + float64(tileSize)/2
		}
	}
	return fallbackX, fallbackY
}
