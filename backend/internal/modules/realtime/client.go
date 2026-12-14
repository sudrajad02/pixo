package realtime

import (
	"context"
	"encoding/json"
	"sync"
	"time"

	"pixo/backend/internal/platform/middleware"

	"github.com/coder/websocket"
)

const (
	writeWait      = 10 * time.Second
	pingPeriod     = 30 * time.Second
	maxMessageSize = 64 * 1024
)

type Client struct {
	room *Room
	conn *websocket.Conn

	userID     uint64
	userUUID   string
	name       string
	avatarKey  string
	avatarURL  string
	status     string
	statusText string

	send      chan []byte
	closeOnce sync.Once
	closed    bool
	mu        sync.Mutex
	limiter   *middleware.RateLimiter
}

func newClient(
	room *Room,
	conn *websocket.Conn,
	userID uint64,
	userUUID, name, avatarKey, avatarURL, status, statusText string,
) *Client {
	return &Client{
		room:       room,
		conn:       conn,
		userID:     userID,
		userUUID:   userUUID,
		name:       name,
		avatarKey:  avatarKey,
		avatarURL:  avatarURL,
		status:     status,
		statusText: statusText,
		send:       make(chan []byte, 128),
		limiter:    middleware.NewRateLimiter(60, 120),
	}
}

func (c *Client) enqueue(msg []byte) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.closed {
		return
	}
	select {
	case c.send <- msg:
	default:
		// Slow consumer: drop oldest non-critical delta if buffer full
	}
}

func (c *Client) closeSend() {
	c.closeOnce.Do(func() {
		c.mu.Lock()
		c.closed = true
		close(c.send)
		c.mu.Unlock()
	})
}

func (c *Client) readPump(ctx context.Context) {
	defer func() {
		select {
		case c.room.unregister <- c:
		case <-c.room.doneCh:
		}
		_ = c.conn.Close(websocket.StatusNormalClosure, "bye")
	}()

	c.conn.SetReadLimit(maxMessageSize)

	for {
		msgType, data, err := c.conn.Read(ctx)
		if err != nil {
			return
		}
		if msgType != websocket.MessageText {
			continue
		}
		if !c.limiter.Allow(c.userUUID) {
			continue
		}

		var env Envelope
		if err := json.Unmarshal(data, &env); err != nil || env.Type == "" {
			continue
		}

		select {
		case c.room.inbound <- inboundEvent{client: c, env: env}:
		case <-c.room.stopCh:
			return
		}
	}
}

func (c *Client) writePump(ctx context.Context) {
	ticker := time.NewTicker(pingPeriod)
	defer ticker.Stop()

	for {
		select {
		case msg, ok := <-c.send:
			if !ok {
				_ = c.conn.Close(websocket.StatusNormalClosure, "room closed")
				return
			}
			wCtx, cancel := context.WithTimeout(ctx, writeWait)
			err := c.conn.Write(wCtx, websocket.MessageText, msg)
			cancel()
			if err != nil {
				return
			}

		case <-ticker.C:
			pCtx, cancel := context.WithTimeout(ctx, writeWait)
			err := c.conn.Ping(pCtx)
			cancel()
			if err != nil {
				return
			}

		case <-ctx.Done():
			return
		}
	}
}
