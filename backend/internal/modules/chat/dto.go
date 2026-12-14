package chat

import "time"

type MessageDTO struct {
	ID         string    `json:"id"`
	SenderUUID string    `json:"sender_uuid"`
	SenderName string    `json:"sender_name"`
	Scope      string    `json:"scope"`
	ZoneID     string    `json:"zone_id,omitempty"`
	Content    string    `json:"content"`
	CreatedAt  time.Time `json:"created_at"`
}

func ToDTO(m *Message) MessageDTO {
	return MessageDTO{
		ID:         m.UUID.String(),
		SenderUUID: m.Sender.UUID.String(),
		SenderName: m.Sender.Name,
		Scope:      m.Scope,
		ZoneID:     m.ZoneID,
		Content:    m.Content,
		CreatedAt:  m.CreatedAt,
	}
}
