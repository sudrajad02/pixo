package realtime

import (
	"context"
	"encoding/json"
	"log/slog"
	"sync/atomic"
	"time"

	"pixo/backend/internal/modules/chat"
	"pixo/backend/internal/modules/mapdata"

	"github.com/google/uuid"
)

type inboundEvent struct {
	client *Client
	env    Envelope
}

type Room struct {
	spaceID   uint64
	spaceUUID string
	tileSize  int
	spawnX    float64
	spawnY    float64
	mapVer    atomic.Int64

	hub     *Hub
	chatSvc *chat.Service
	logger  *slog.Logger

	clients    map[string]*Client
	players    map[string]*PlayerState
	peersCache map[string][]string
	peerSets   map[string]map[string]bool

	register      chan *Client
	unregister    chan *Client
	inbound       chan inboundEvent
	broadcast     chan []byte
	profileUpdate chan PlayerProfileUpdatePayload
	countReq      chan chan int
	stopCh        chan struct{}
	doneCh        chan struct{}
}

func newRoom(
	spaceID uint64,
	spaceUUID string,
	tileSize int,
	mapVersion int,
	spawnX, spawnY float64,
	hub *Hub,
	chatSvc *chat.Service,
	logger *slog.Logger,
) *Room {
	r := &Room{
		spaceID:    spaceID,
		spaceUUID:  spaceUUID,
		tileSize:   tileSize,
		spawnX:     spawnX,
		spawnY:     spawnY,
		hub:        hub,
		chatSvc:    chatSvc,
		logger:     logger,
		clients:    make(map[string]*Client),
		players:    make(map[string]*PlayerState),
		peersCache: make(map[string][]string),
		peerSets:   make(map[string]map[string]bool),
		register:      make(chan *Client, 32),
		unregister:    make(chan *Client, 32),
		inbound:       make(chan inboundEvent, 256),
		broadcast:     make(chan []byte, 64),
		profileUpdate: make(chan PlayerProfileUpdatePayload, 64),
		countReq:      make(chan chan int, 16),
		stopCh:        make(chan struct{}),
		doneCh:        make(chan struct{}),
	}
	r.mapVer.Store(int64(mapVersion))
	return r
}

func (r *Room) run() {
	defer close(r.doneCh)
	ticker := time.NewTicker(50 * time.Millisecond) // 20 Hz tick broadcast
	defer ticker.Stop()

	for {
		select {
		case <-r.stopCh:
			for _, c := range r.clients {
				c.closeSend()
			}
			return

		case c := <-r.register:
			r.handleRegister(c)

		case c := <-r.unregister:
			if r.handleUnregister(c) {
				return
			}

		case ev := <-r.inbound:
			r.handleInbound(ev)

		case msg := <-r.broadcast:
			r.broadcastBytes(msg)

		case upd := <-r.profileUpdate:
			r.handleProfileUpdate(upd)

		case ch := <-r.countReq:
			ch <- len(r.clients)

		case <-ticker.C:
			r.flushTick()
		}
	}
}

func (r *Room) handleRegister(c *Client) {
	// If same user connects from a fresh tab, replace stale connection cleanly
	if old, exists := r.clients[c.userUUID]; exists {
		old.closeSend()
		delete(r.clients, c.userUUID)
		delete(r.players, c.userUUID)
	}

	ps := &PlayerState{
		UserID:     c.userID,
		UserUUID:   c.userUUID,
		Name:       c.name,
		AvatarKey:  c.avatarKey,
		AvatarURL:  c.avatarURL,
		X:          r.spawnX,
		Y:          r.spawnY,
		Dir:        "down",
		Moving:     false,
		ZoneID:     "",
		Status:     c.status,
		StatusText: c.statusText,
		MicOn:      false,
		CamOn:      false,
	}

	r.clients[c.userUUID] = c
	r.players[c.userUUID] = ps

	// Send full snapshot to the newly joined client
	snapshots := make([]PlayerSnapshot, 0, len(r.players))
	for _, p := range r.players {
		snapshots = append(snapshots, p.Snapshot())
	}
	if pkt, err := encodeEnvelope("room_state", RoomStatePayload{
		SelfUUID:   c.userUUID,
		Players:    snapshots,
		MapVersion: int(r.mapVer.Load()),
	}); err == nil {
		c.enqueue(pkt)
	}

	// Notify other players
	if pkt, err := encodeEnvelope("player_joined", ps.Snapshot()); err == nil {
		r.broadcastExcept(pkt, c.userUUID)
	}

	r.recalculateProximity()
}

func (r *Room) handleUnregister(c *Client) bool {
	existing, ok := r.clients[c.userUUID]
	if !ok || existing != c {
		return false
	}
	delete(r.clients, c.userUUID)
	delete(r.players, c.userUUID)
	delete(r.peersCache, c.userUUID)
	delete(r.peerSets, c.userUUID)
	c.closeSend()

	if pkt, err := encodeEnvelope("player_left", PlayerLeftPayload{UserUUID: c.userUUID}); err == nil {
		r.broadcastBytes(pkt)
	}

	r.recalculateProximity()

	if len(r.clients) == 0 {
		r.hub.removeRoomIfEmpty(r.spaceID, r)
		return true
	}
	return false
}

func (r *Room) handleInbound(ev inboundEvent) {
	p, ok := r.players[ev.client.userUUID]
	if !ok {
		return
	}

	switch ev.env.Type {
	case "player_move":
		var payload PlayerMovePayload
		if err := json.Unmarshal(ev.env.Payload, &payload); err != nil {
			return
		}
		prevZone := p.ZoneID
		p.X = payload.X
		p.Y = payload.Y
		if payload.Dir != "" {
			p.Dir = payload.Dir
		}
		p.Moving = payload.Moving
		p.ZoneID = payload.ZoneID
		p.Dirty = true

		if prevZone != p.ZoneID {
			r.recalculateProximity()
		}

	case "player_status":
		var payload PlayerStatusPayload
		if err := json.Unmarshal(ev.env.Payload, &payload); err != nil {
			return
		}
		if payload.Status != "" {
			p.Status = payload.Status
		}
		p.StatusText = payload.StatusText
		if payload.MicOn != nil {
			p.MicOn = *payload.MicOn
		}
		if payload.CamOn != nil {
			p.CamOn = *payload.CamOn
		}
		if pkt, err := encodeEnvelope("player_status_update", PlayerStatusUpdatePayload{
			UserUUID:   p.UserUUID,
			Status:     p.Status,
			StatusText: p.StatusText,
			MicOn:      p.MicOn,
			CamOn:      p.CamOn,
		}); err == nil {
			r.broadcastBytes(pkt)
		}

	case "chat_send":
		var payload ChatSendPayload
		if err := json.Unmarshal(ev.env.Payload, &payload); err != nil {
			return
		}
		r.handleChatSend(p, payload)

	case "emote":
		var payload EmotePayload
		if err := json.Unmarshal(ev.env.Payload, &payload); err != nil || payload.EmoteID == "" {
			return
		}
		if pkt, err := encodeEnvelope("emote_broadcast", EmoteBroadcastPayload{
			UserUUID: p.UserUUID,
			EmoteID:  payload.EmoteID,
		}); err == nil {
			r.broadcastBytes(pkt)
		}

	case "whiteboard_sync":
		var payload WhiteboardSyncPayload
		if err := json.Unmarshal(ev.env.Payload, &payload); err != nil || payload.ObjectUUID == "" {
			return
		}
		if pkt, err := encodeEnvelope("whiteboard_sync", payload); err == nil {
			r.broadcastExcept(pkt, p.UserUUID)
		}
	}
}

func (r *Room) handleChatSend(sender *PlayerState, payload ChatSendPayload) {
	if payload.Content == "" {
		return
	}

	if payload.Scope == chat.ScopeNearby {
		msg := ChatMessagePayload{
			ID:         uuid.NewString(),
			SenderUUID: sender.UserUUID,
			SenderName: sender.Name,
			Scope:      chat.ScopeNearby,
			ZoneID:     sender.ZoneID,
			Content:    payload.Content,
			CreatedAt:  time.Now().UTC(),
		}
		pkt, err := encodeEnvelope("chat_message", msg)
		if err != nil {
			return
		}
		if c, ok := r.clients[sender.UserUUID]; ok {
			c.enqueue(pkt)
		}
		for _, peerUUID := range r.peersCache[sender.UserUUID] {
			if c, ok := r.clients[peerUUID]; ok {
				c.enqueue(pkt)
			}
		}
		return
	}

	// Global chat persisted in PostgreSQL
	saved, err := r.chatSvc.SaveGlobalMessage(
		context.Background(),
		r.spaceID,
		sender.UserID,
		sender.UserUUID,
		sender.Name,
		payload.Content,
	)
	if err != nil {
		return
	}
	if pkt, err := encodeEnvelope("chat_message", ChatMessagePayload{
		ID:         saved.ID,
		SenderUUID: saved.SenderUUID,
		SenderName: saved.SenderName,
		Scope:      saved.Scope,
		Content:    saved.Content,
		CreatedAt:  saved.CreatedAt,
	}); err == nil {
		r.broadcastBytes(pkt)
	}
}

func (r *Room) flushTick() {
	var deltas []PlayerDelta
	hasDirty := false

	for _, p := range r.players {
		if p.Dirty {
			hasDirty = true
			p.Dirty = false
			deltas = append(deltas, PlayerDelta{
				UserUUID: p.UserUUID,
				X:        p.X,
				Y:        p.Y,
				Dir:      p.Dir,
				Moving:   p.Moving,
				ZoneID:   p.ZoneID,
			})
		}
	}

	if hasDirty {
		if pkt, err := encodeEnvelope("players_delta", PlayersDeltaPayload{Updates: deltas}); err == nil {
			r.broadcastBytes(pkt)
		}
		r.recalculateProximity()
	}
}

func (r *Room) recalculateProximity() {
	nextPeers := ComputeProximityPeers(r.players, r.tileSize, r.peerSets)
	for uuidKey, peers := range nextPeers {
		if !EqualStringSlices(r.peersCache[uuidKey], peers) {
			r.peersCache[uuidKey] = peers
			set := make(map[string]bool, len(peers))
			for _, p := range peers {
				set[p] = true
			}
			r.peerSets[uuidKey] = set

			zoneID := ""
			if ps, ok := r.players[uuidKey]; ok {
				zoneID = ps.ZoneID
			}
			if c, ok := r.clients[uuidKey]; ok {
				if pkt, err := encodeEnvelope("proximity_update", ProximityUpdatePayload{
					PeerUUIDs:    peers,
					ActiveZoneID: zoneID,
				}); err == nil {
					c.enqueue(pkt)
				}
			}
		}
	}
}

func (r *Room) broadcastMapObjects(version int, objects []mapdata.MapObjectDTO) {
	r.mapVer.Store(int64(version))
	pkt, err := encodeEnvelope("map_objects_updated", MapObjectsUpdatedPayload{
		MapVersion: version,
		Objects:    objects,
	})
	if err != nil {
		return
	}
	select {
	case r.broadcast <- pkt:
	case <-r.stopCh:
	case <-r.doneCh:
	}
}

func (r *Room) broadcastUserProfile(upd PlayerProfileUpdatePayload) {
	select {
	case r.profileUpdate <- upd:
	case <-r.stopCh:
	case <-r.doneCh:
	}
}

func (r *Room) handleProfileUpdate(upd PlayerProfileUpdatePayload) {
	p, ok := r.players[upd.UserUUID]
	if !ok {
		return
	}
	if upd.Name != "" {
		p.Name = upd.Name
	}
	if upd.AvatarKey != "" {
		p.AvatarKey = upd.AvatarKey
	}
	p.AvatarURL = upd.AvatarURL
	if upd.Status != "" {
		p.Status = upd.Status
	}
	p.StatusText = upd.StatusText

	if pkt, err := encodeEnvelope("player_profile_update", PlayerProfileUpdatePayload{
		UserUUID:   p.UserUUID,
		Name:       p.Name,
		AvatarKey:  p.AvatarKey,
		AvatarURL:  p.AvatarURL,
		Status:     p.Status,
		StatusText: p.StatusText,
	}); err == nil {
		r.broadcastBytes(pkt)
	}
}

func (r *Room) broadcastBytes(pkt []byte) {
	for _, c := range r.clients {
		c.enqueue(pkt)
	}
}

func (r *Room) broadcastExcept(pkt []byte, excludeUUID string) {
	for uuidKey, c := range r.clients {
		if uuidKey != excludeUUID {
			c.enqueue(pkt)
		}
	}
}

func (r *Room) onlineCount() int {
	ch := make(chan int, 1)
	select {
	case r.countReq <- ch:
		select {
		case n := <-ch:
			return n
		case <-r.doneCh:
			return 0
		}
	case <-r.doneCh:
		return 0
	case <-r.stopCh:
		return 0
	}
}

func (r *Room) stop() {
	select {
	case <-r.stopCh:
	default:
		close(r.stopCh)
	}
	<-r.doneCh
}

func encodeEnvelope(msgType string, payload any) ([]byte, error) {
	rawPayload, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	return json.Marshal(Envelope{
		Type:    msgType,
		Payload: rawPayload,
	})
}
