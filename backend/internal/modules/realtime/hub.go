package realtime

import (
	"context"
	"log/slog"
	"sync"

	"pixo/backend/internal/modules/chat"
	"pixo/backend/internal/modules/mapdata"
)

type Hub struct {
	mu      sync.RWMutex
	rooms   map[uint64]*Room
	chatSvc *chat.Service
	logger  *slog.Logger
}

func NewHub(chatSvc *chat.Service, logger *slog.Logger) *Hub {
	return &Hub{
		rooms:   make(map[uint64]*Room),
		chatSvc: chatSvc,
		logger:  logger,
	}
}

func (h *Hub) getOrCreateRoom(
	spaceID uint64,
	spaceUUID string,
	tileSize int,
	mapVersion int,
	spawnX, spawnY float64,
) *Room {
	h.mu.Lock()
	defer h.mu.Unlock()

	if r, ok := h.rooms[spaceID]; ok {
		return r
	}

	r := newRoom(spaceID, spaceUUID, tileSize, mapVersion, spawnX, spawnY, h, h.chatSvc, h.logger)
	h.rooms[spaceID] = r
	go r.run()
	return r
}

func (h *Hub) removeRoomIfEmpty(spaceID uint64, target *Room) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if cur, ok := h.rooms[spaceID]; ok && cur == target {
		delete(h.rooms, spaceID)
	}
}

func (h *Hub) GetOnlineCount(spaceID uint64) int {
	h.mu.RLock()
	r, ok := h.rooms[spaceID]
	h.mu.RUnlock()
	if !ok {
		return 0
	}
	return r.onlineCount()
}

func (h *Hub) BroadcastMapObjects(spaceID uint64, version int, objects []mapdata.MapObjectDTO) {
	h.mu.RLock()
	r, ok := h.rooms[spaceID]
	h.mu.RUnlock()
	if ok {
		r.broadcastMapObjects(version, objects)
	}
}

func (h *Hub) BroadcastUserProfile(userUUID, name, avatarKey, avatarURL, status, statusText string) {
	h.mu.RLock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, r := range h.rooms {
		rooms = append(rooms, r)
	}
	h.mu.RUnlock()

	upd := PlayerProfileUpdatePayload{
		UserUUID:   userUUID,
		Name:       name,
		AvatarKey:  avatarKey,
		AvatarURL:  avatarURL,
		Status:     status,
		StatusText: statusText,
	}
	for _, r := range rooms {
		r.broadcastUserProfile(upd)
	}
}

func (h *Hub) CloseRoom(spaceID uint64) {
	h.mu.Lock()
	r, ok := h.rooms[spaceID]
	if ok {
		delete(h.rooms, spaceID)
	}
	h.mu.Unlock()
	if ok {
		r.stop()
	}
}

func (h *Hub) Shutdown(_ context.Context) {
	h.mu.Lock()
	rooms := make([]*Room, 0, len(h.rooms))
	for id, r := range h.rooms {
		rooms = append(rooms, r)
		delete(h.rooms, id)
	}
	h.mu.Unlock()

	for _, r := range rooms {
		r.stop()
	}
}
