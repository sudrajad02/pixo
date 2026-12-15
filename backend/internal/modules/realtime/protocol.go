package realtime

import (
	"encoding/json"
	"time"

	"pixo/backend/internal/modules/mapdata"
)

type Envelope struct {
	Type    string          `json:"type"`
	Payload json.RawMessage `json:"payload"`
}

// Inbound payloads (Client -> Server)

type PlayerMovePayload struct {
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Dir    string  `json:"dir"`
	Moving bool    `json:"moving"`
	ZoneID string  `json:"zoneId"`
}

type PlayerStatusPayload struct {
	Status     string `json:"status"`
	StatusText string `json:"statusText"`
	MicOn      *bool  `json:"micOn,omitempty"`
	CamOn      *bool  `json:"camOn,omitempty"`
}

type ChatSendPayload struct {
	Scope   string `json:"scope"`
	Content string `json:"content"`
}

type EmotePayload struct {
	EmoteID string `json:"emoteId"`
}

type WhiteboardSyncPayload struct {
	ObjectUUID string          `json:"objectUuid"`
	Elements   json.RawMessage `json:"elements"`
}

// Outbound payloads (Server -> Client)

type PlayerSnapshot struct {
	UserUUID   string  `json:"userUuid"`
	Name       string  `json:"name"`
	AvatarKey  string  `json:"avatarKey"`
	AvatarURL  string  `json:"avatarUrl"`
	X          float64 `json:"x"`
	Y          float64 `json:"y"`
	Dir        string  `json:"dir"`
	Moving     bool    `json:"moving"`
	ZoneID     string  `json:"zoneId"`
	Status     string  `json:"status"`
	StatusText string  `json:"statusText"`
	MicOn      bool    `json:"micOn"`
	CamOn      bool    `json:"camOn"`
}

type RoomStatePayload struct {
	SelfUUID   string           `json:"selfUuid"`
	Players    []PlayerSnapshot `json:"players"`
	MapVersion int              `json:"mapVersion"`
}

type PlayerLeftPayload struct {
	UserUUID string `json:"userUuid"`
}

type PlayerDelta struct {
	UserUUID string  `json:"userUuid"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
	Dir      string  `json:"dir"`
	Moving   bool    `json:"moving"`
	ZoneID   string  `json:"zoneId"`
}

type PlayersDeltaPayload struct {
	Updates []PlayerDelta `json:"updates"`
}

type PlayerStatusUpdatePayload struct {
	UserUUID   string `json:"userUuid"`
	Status     string `json:"status"`
	StatusText string `json:"statusText"`
	MicOn      bool   `json:"micOn"`
	CamOn      bool   `json:"camOn"`
}

type PlayerProfileUpdatePayload struct {
	UserUUID   string `json:"userUuid"`
	Name       string `json:"name"`
	AvatarKey  string `json:"avatarKey"`
	AvatarURL  string `json:"avatarUrl"`
	Status     string `json:"status"`
	StatusText string `json:"statusText"`
}

type ProximityUpdatePayload struct {
	PeerUUIDs    []string `json:"peerUuids"`
	ActiveZoneID string   `json:"activeZoneId"`
}

type ChatMessagePayload struct {
	ID         string    `json:"id"`
	SenderUUID string    `json:"senderUuid"`
	SenderName string    `json:"senderName"`
	Scope      string    `json:"scope"`
	ZoneID     string    `json:"zoneId,omitempty"`
	Content    string    `json:"content"`
	CreatedAt  time.Time `json:"createdAt"`
}

type EmoteBroadcastPayload struct {
	UserUUID string `json:"userUuid"`
	EmoteID  string `json:"emoteId"`
}

type MapObjectsUpdatedPayload struct {
	MapVersion int                    `json:"mapVersion"`
	Objects    []mapdata.MapObjectDTO `json:"objects"`
}

type ErrorPayload struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}
