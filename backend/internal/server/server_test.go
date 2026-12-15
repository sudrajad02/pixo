package server

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"pixo/backend/internal/config"
	"pixo/backend/internal/modules/mapdata"
	"pixo/backend/internal/platform/database"
	"pixo/backend/internal/platform/storage"

	"github.com/coder/websocket"
	"github.com/glebarez/sqlite"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func setupTestApp(t *testing.T) (*App, *gorm.DB, string) {
	t.Helper()

	var db *gorm.DB
	var err error

	if pgURL := os.Getenv("TEST_DATABASE_URL"); pgURL != "" {
		db, err = database.Connect(pgURL, false)
		if err != nil {
			t.Fatalf("connect test postgres: %v", err)
		}
		// Clean schema for deterministic test run
		_ = db.Exec("DROP TABLE IF EXISTS messages, whiteboard_states, space_members, spaces, map_objects, maps, refresh_tokens, users CASCADE").Error
	} else {
		db, err = gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
		if err != nil {
			t.Fatalf("open sqlite memory db: %v", err)
		}
	}

	if err := MigrateAll(db); err != nil {
		t.Fatalf("MigrateAll: %v", err)
	}
	if err := mapdata.SeedTemplates(context.Background(), db); err != nil {
		t.Fatalf("SeedTemplates: %v", err)
	}

	uploadDir := t.TempDir()
	store, err := storage.NewLocalStorage(uploadDir)
	if err != nil {
		t.Fatalf("NewLocalStorage: %v", err)
	}

	cfg := config.Config{
		AppEnv:             "test",
		Port:               "0",
		JWTAccessSecret:    "test-access-secret-min-32-characters-long",
		JWTRefreshSecret:   "test-refresh-secret-min-32-characters-long",
		JWTAccessTTL:       15 * time.Minute,
		JWTRefreshTTL:      7 * 24 * time.Hour,
		CORSAllowedOrigins: []string{"http://localhost:5173", "http://127.0.0.1"},
		UploadDir:          uploadDir,
	}

	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	app := NewApp(cfg, db, store, logger)
	return app, db, uploadDir
}

func doJSON(t *testing.T, handler http.Handler, method, path, token string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatalf("encode body: %v", err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	return rec
}

func assertValidUUID(t *testing.T, val string, fieldName string) {
	t.Helper()
	if _, err := uuid.Parse(val); err != nil {
		t.Fatalf("expected %s to be a valid UUID, got %q: %v", fieldName, val, err)
	}
}

func TestStrictAuthAndDualIDAndEndToEndFlow(t *testing.T) {
	app, _, _ := setupTestApp(t)
	h := app.Router

	// 1. Strict Auth: unauthenticated requests MUST be 401
	for _, ep := range []struct {
		method string
		path   string
	}{
		{"GET", "/api/v1/users/me"},
		{"GET", "/api/v1/spaces"},
		{"GET", "/api/v1/maps/templates"},
		{"POST", "/api/v1/spaces/fake-slug/media-token"},
		{"GET", "/ws/spaces/fake-slug"},
		{"GET", "/ws/spaces/fake-slug?ticket=invalid-ticket"},
	} {
		rec := doJSON(t, h, ep.method, ep.path, "", nil)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401 for unauthenticated %s %s, got %d: %s", ep.method, ep.path, rec.Code, rec.Body.String())
		}
	}

	// 2. Register User A & User B
	regA := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Alice",
		"email":    "alice@pixo.test",
		"password": "StrongPassword123!",
	})
	if regA.Code != http.StatusCreated {
		t.Fatalf("register A failed: %d %s", regA.Code, regA.Body.String())
	}

	// Duplicate email -> 409
	dupA := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Alice2",
		"email":    "alice@pixo.test",
		"password": "StrongPassword123!",
	})
	if dupA.Code != http.StatusConflict {
		t.Fatalf("expected 409 on duplicate email, got %d", dupA.Code)
	}

	var regAResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
			User        struct {
				ID   string `json:"id"`
				Name string `json:"name"`
			} `json:"user"`
		} `json:"data"`
	}
	if err := json.Unmarshal(regA.Body.Bytes(), &regAResp); err != nil {
		t.Fatalf("unmarshal regA: %v", err)
	}
	assertValidUUID(t, regAResp.Data.User.ID, "user.id")
	if strings.Contains(regA.Body.String(), "password_hash") {
		t.Fatalf("password_hash leaked in JSON response")
	}

	// Refresh cookie rotation check
	cookiesA := regA.Result().Cookies()
	if len(cookiesA) == 0 {
		t.Fatalf("expected refresh cookie on register")
	}
	oldCookie := cookiesA[0]
	refRec := doJSON(t, h, "POST", "/api/v1/auth/refresh", "", nil, oldCookie)
	if refRec.Code != http.StatusOK {
		t.Fatalf("refresh failed: %d %s", refRec.Code, refRec.Body.String())
	}
	// Old rotated cookie MUST now be rejected
	reusedRef := doJSON(t, h, "POST", "/api/v1/auth/refresh", "", nil, oldCookie)
	if reusedRef.Code != http.StatusUnauthorized {
		t.Fatalf("expected reused rotated refresh token to be rejected 401, got %d", reusedRef.Code)
	}

	var refResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
		} `json:"data"`
	}
	_ = json.Unmarshal(refRec.Body.Bytes(), &refResp)
	tokenA := refResp.Data.AccessToken

	regB := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Bob",
		"email":    "bob@pixo.test",
		"password": "StrongPassword123!",
	})
	if regB.Code != http.StatusCreated {
		t.Fatalf("register B failed: %d", regB.Code)
	}
	var regBResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
			User        struct {
				ID string `json:"id"`
			} `json:"user"`
		} `json:"data"`
	}
	_ = json.Unmarshal(regB.Body.Bytes(), &regBResp)
	tokenB := regBResp.Data.AccessToken
	userBUUID := regBResp.Data.User.ID
	userAUUID := regAResp.Data.User.ID

	// 3. Seeded template maps check
	tplRec := doJSON(t, h, "GET", "/api/v1/maps/templates", tokenA, nil)
	if tplRec.Code != http.StatusOK {
		t.Fatalf("list templates failed: %d", tplRec.Code)
	}
	var tplResp struct {
		Data []struct {
			ID   string `json:"id"`
			Slug string `json:"slug"`
		} `json:"data"`
	}
	_ = json.Unmarshal(tplRec.Body.Bytes(), &tplResp)
	if len(tplResp.Data) < 2 {
		t.Fatalf("expected >= 2 seeded template maps, got %d", len(tplResp.Data))
	}
	assertValidUUID(t, tplResp.Data[0].ID, "map.id")

	// 4. Space creation, invite code join, and Owner RBAC
	spRec := doJSON(t, h, "POST", "/api/v1/spaces", tokenA, map[string]any{
		"name":     "Engineering HQ",
		"map_uuid": tplResp.Data[0].ID,
	})
	if spRec.Code != http.StatusCreated {
		t.Fatalf("create space failed: %d %s", spRec.Code, spRec.Body.String())
	}
	var spResp struct {
		Data struct {
			ID         string `json:"id"`
			Slug       string `json:"slug"`
			InviteCode string `json:"invite_code"`
			OwnerID    string `json:"owner_id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &spResp)
	assertValidUUID(t, spResp.Data.ID, "space.id")
	assertValidUUID(t, spResp.Data.OwnerID, "space.owner_id")

	// User B joins via invite code
	joinRec := doJSON(t, h, "POST", "/api/v1/spaces/join-by-code", tokenB, map[string]string{
		"invite_code": spResp.Data.InviteCode,
	})
	if joinRec.Code != http.StatusOK {
		t.Fatalf("join by code failed: %d %s", joinRec.Code, joinRec.Body.String())
	}

	// Non-owner User B cannot PATCH or DELETE space -> 403
	forbRec := doJSON(t, h, "PATCH", "/api/v1/spaces/"+spResp.Data.Slug, tokenB, map[string]string{"name": "Hacked"})
	if forbRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for non-owner update, got %d", forbRec.Code)
	}

	// 5. Custom Map Upload to Local Storage + Safe Serving
	var mpBody bytes.Buffer
	mw := multipart.NewWriter(&mpBody)
	_ = mw.WriteField("name", "Custom Studio")
	_ = mw.WriteField("description", "Uploaded map")
	seedRaw, err := os.ReadFile(filepath.Join("..", "platform", "database", "seeddata", "cozy-lounge.json"))
	if err != nil {
		t.Fatalf("read seed map: %v", err)
	}
	tmPart, _ := mw.CreateFormFile("tilemap", "custom.json")
	_, _ = tmPart.Write(seedRaw)
	tsPart, _ := mw.CreateFormFile("tilesets", "office_tileset.png")
	_, _ = tsPart.Write([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D})
	_ = mw.Close()

	upReq := httptest.NewRequest("POST", "/api/v1/maps/custom", &mpBody)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upReq.Header.Set("Authorization", "Bearer "+tokenA)
	upRec := httptest.NewRecorder()
	h.ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusCreated {
		t.Fatalf("custom map upload failed: %d %s", upRec.Code, upRec.Body.String())
	}
	if !strings.Contains(upRec.Body.String(), "/uploads/maps/") {
		t.Fatalf("expected rewritten /uploads/maps/ tileset URL in response: %s", upRec.Body.String())
	}

	// 6. Owner In-App Object Placement Editor
	objCreate := doJSON(t, h, "POST", "/api/v1/spaces/"+spResp.Data.Slug+"/objects", tokenA, map[string]any{
		"object_type": "whiteboard",
		"label":       "Team Retro Board",
		"tile_x":      12,
		"tile_y":      12,
		"config_json": map[string]string{"boardKey": "retro-1"},
	})
	if objCreate.Code != http.StatusCreated {
		t.Fatalf("create object failed: %d %s", objCreate.Code, objCreate.Body.String())
	}
	var objResp struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(objCreate.Body.Bytes(), &objResp)
	assertValidUUID(t, objResp.Data.ID, "object.id")

	// 7. Live WebSocket Multiplayer, Proximity & Chat
	srv := httptest.NewServer(h)
	defer srv.Close()
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http")

	issueTicket := func(token string) string {
		r := doJSON(t, h, "POST", "/api/v1/auth/ws-ticket", token, nil)
		if r.Code != http.StatusOK {
			t.Fatalf("ws-ticket failed: %d %s", r.Code, r.Body.String())
		}
		var tr struct {
			Data struct {
				Ticket string `json:"ticket"`
			} `json:"data"`
		}
		_ = json.Unmarshal(r.Body.Bytes(), &tr)
		return tr.Data.Ticket
	}

	ticketA := issueTicket(tokenA)
	ticketB := issueTicket(tokenB)

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	connA, _, err := websocket.Dial(ctx, wsBase+"/ws/spaces/"+spResp.Data.Slug+"?ticket="+ticketA, nil)
	if err != nil {
		t.Fatalf("ws dial A: %v", err)
	}
	defer connA.CloseNow()

	// Single-use ticket reuse MUST fail
	_, respReuse, errReuse := websocket.Dial(ctx, wsBase+"/ws/spaces/"+spResp.Data.Slug+"?ticket="+ticketA, nil)
	if errReuse == nil && respReuse != nil && respReuse.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected ticket reuse rejection")
	}

	connB, _, err := websocket.Dial(ctx, wsBase+"/ws/spaces/"+spResp.Data.Slug+"?ticket="+ticketB, nil)
	if err != nil {
		t.Fatalf("ws dial B: %v", err)
	}
	defer connB.CloseNow()

	// Both are at spawn (same location) -> proximity_update should connect A and B
	waitForEvent := func(conn *websocket.Conn, wantType string, check func(json.RawMessage) bool) {
		deadline := time.Now().Add(4 * time.Second)
		for time.Now().Before(deadline) {
			readCtx, c := context.WithTimeout(ctx, 2*time.Second)
			_, data, err := conn.Read(readCtx)
			c()
			if err != nil {
				t.Fatalf("ws read waiting for %s: %v", wantType, err)
			}
			var env struct {
				Type    string          `json:"type"`
				Payload json.RawMessage `json:"payload"`
			}
			if err := json.Unmarshal(data, &env); err == nil && env.Type == wantType {
				if check == nil || check(env.Payload) {
					return
				}
			}
		}
		t.Fatalf("timed out waiting for WS event %s", wantType)
	}

	waitForEvent(connA, "proximity_update", func(raw json.RawMessage) bool {
		return strings.Contains(string(raw), userBUUID)
	})
	waitForEvent(connB, "proximity_update", func(raw json.RawMessage) bool {
		return strings.Contains(string(raw), userAUUID)
	})

	// Send global chat from A and verify B receives + DB persists
	chatPkt, _ := json.Marshal(map[string]any{
		"type":    "chat_send",
		"payload": map[string]string{"scope": "global", "content": "Hello team from Pixo!"},
	})
	if err := connA.Write(ctx, websocket.MessageText, chatPkt); err != nil {
		t.Fatalf("ws write chat: %v", err)
	}
	waitForEvent(connB, "chat_message", func(raw json.RawMessage) bool {
		return strings.Contains(string(raw), "Hello team from Pixo!")
	})

	// Verify global chat history persisted in DB
	histRec := doJSON(t, h, "GET", "/api/v1/spaces/"+spResp.Data.Slug+"/messages", tokenB, nil)
	if histRec.Code != http.StatusOK || !strings.Contains(histRec.Body.String(), "Hello team from Pixo!") {
		t.Fatalf("expected persisted global chat in history, got %d: %s", histRec.Code, histRec.Body.String())
	}

	// Private Zone Isolation via WebSocket: A steps into meeting-room-a while B stays outside
	moveA, _ := json.Marshal(map[string]any{
		"type":    "player_move",
		"payload": map[string]any{"x": 100, "y": 100, "dir": "up", "moving": true, "zoneId": "meeting-room-a"},
	})
	if err := connA.Write(ctx, websocket.MessageText, moveA); err != nil {
		t.Fatalf("ws write moveA: %v", err)
	}
	waitForEvent(connA, "proximity_update", func(raw json.RawMessage) bool {
		return !strings.Contains(string(raw), userBUUID) && strings.Contains(string(raw), "meeting-room-a")
	})

	// B enters meeting-room-a far away -> reconnects!
	moveB, _ := json.Marshal(map[string]any{
		"type":    "player_move",
		"payload": map[string]any{"x": 280, "y": 240, "dir": "left", "moving": true, "zoneId": "meeting-room-a"},
	})
	if err := connB.Write(ctx, websocket.MessageText, moveB); err != nil {
		t.Fatalf("ws write moveB: %v", err)
	}
	waitForEvent(connA, "proximity_update", func(raw json.RawMessage) bool {
		return strings.Contains(string(raw), userBUUID)
	})
}

func TestWhiteboardPersistenceEmbedEditAndFiveTemplates(t *testing.T) {
	app, _, _ := setupTestApp(t)
	h := app.Router

	reg := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Owner Dev",
		"email":    "owner@pixo.test",
		"password": "password123",
	})
	if reg.Code != http.StatusCreated {
		t.Fatalf("register failed: %d %s", reg.Code, reg.Body.String())
	}
	var authResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
		} `json:"data"`
	}
	_ = json.Unmarshal(reg.Body.Bytes(), &authResp)
	token := authResp.Data.AccessToken

	// 1. Verify all 5 built-in templates are seeded
	tplRec := doJSON(t, h, "GET", "/api/v1/maps/templates", token, nil)
	if tplRec.Code != http.StatusOK {
		t.Fatalf("list templates failed: %d", tplRec.Code)
	}
	var tplResp struct {
		Data []struct {
			ID   string `json:"id"`
			Slug string `json:"slug"`
		} `json:"data"`
	}
	_ = json.Unmarshal(tplRec.Body.Bytes(), &tplResp)
	if len(tplResp.Data) != 5 {
		t.Fatalf("expected 5 built-in template maps, got %d", len(tplResp.Data))
	}

	// 2. Create a space on garden-campus template
	var gardenID string
	for _, m := range tplResp.Data {
		if m.Slug == "garden-campus" {
			gardenID = m.ID
		}
	}
	if gardenID == "" {
		t.Fatalf("garden-campus template not found")
	}

	spCreate := doJSON(t, h, "POST", "/api/v1/spaces", token, map[string]any{
		"name":     "Garden HQ",
		"map_uuid": gardenID,
	})
	if spCreate.Code != http.StatusCreated {
		t.Fatalf("create space failed: %d %s", spCreate.Code, spCreate.Body.String())
	}
	var spResp struct {
		Data struct {
			Slug string `json:"slug"`
		} `json:"data"`
	}
	_ = json.Unmarshal(spCreate.Body.Bytes(), &spResp)

	// Fetch space detail to get template object UUIDs
	detailRec := doJSON(t, h, "GET", "/api/v1/spaces/"+spResp.Data.Slug, token, nil)
	var detailResp struct {
		Data struct {
			MapDetail struct {
				Objects []struct {
					ID         string         `json:"id"`
					ObjectType string         `json:"object_type"`
					Label      string         `json:"label"`
					ConfigJSON map[string]any `json:"config_json"`
				} `json:"objects"`
			} `json:"map_detail"`
		} `json:"data"`
	}
	_ = json.Unmarshal(detailRec.Body.Bytes(), &detailResp)

	var wbID, embedID string
	for _, o := range detailResp.Data.MapDetail.Objects {
		if o.ObjectType == "whiteboard" {
			wbID = o.ID
		}
		if o.ObjectType == "embed" {
			embedID = o.ID
		}
	}
	if wbID == "" || embedID == "" {
		t.Fatalf("expected whiteboard and embed objects in garden-campus")
	}

	// 3. Save whiteboard state before first map clone
	saveWb := doJSON(t, h, "PUT", "/api/v1/spaces/"+spResp.Data.Slug+"/whiteboards/"+wbID, token, map[string]any{
		"elements": []map[string]any{{"id": "el-1", "type": "rectangle", "x": 10, "y": 20}},
	})
	if saveWb.Code != http.StatusOK {
		t.Fatalf("save whiteboard failed: %d %s", saveWb.Code, saveWb.Body.String())
	}

	// 4. Edit embed URL on the template map -> triggers clone & UUID remap + whiteboard rebind
	editEmbed := doJSON(t, h, "PATCH", "/api/v1/spaces/"+spResp.Data.Slug+"/objects/"+embedID, token, map[string]any{
		"label":       "Our Figma Prototype",
		"config_json": map[string]any{"url": "https://www.figma.com/file/abc123/Pixo"},
	})
	if editEmbed.Code != http.StatusOK {
		t.Fatalf("update embed failed on first template edit: %d %s", editEmbed.Code, editEmbed.Body.String())
	}
	if !strings.Contains(editEmbed.Body.String(), "Our Figma Prototype") || !strings.Contains(editEmbed.Body.String(), "figma.com") {
		t.Fatalf("expected updated embed response, got %s", editEmbed.Body.String())
	}

	// 5. Re-fetch space detail and confirm saved whiteboard was preserved & rebound to cloned whiteboard UUID
	detailRec2 := doJSON(t, h, "GET", "/api/v1/spaces/"+spResp.Data.Slug, token, nil)
	_ = json.Unmarshal(detailRec2.Body.Bytes(), &detailResp)
	var newWbID string
	for _, o := range detailResp.Data.MapDetail.Objects {
		if o.ObjectType == "whiteboard" {
			newWbID = o.ID
		}
	}
	getWb := doJSON(t, h, "GET", "/api/v1/spaces/"+spResp.Data.Slug+"/whiteboards/"+newWbID, token, nil)
	if getWb.Code != http.StatusOK || !strings.Contains(getWb.Body.String(), "el-1") {
		t.Fatalf("expected persisted whiteboard element after map clone, got %d %s", getWb.Code, getWb.Body.String())
	}
}

func TestRealtimeAvatarAndProfileSyncWithoutRefresh(t *testing.T) {
	app, _, _ := setupTestApp(t)
	h := app.Router

	registerUser := func(name, email string) (string, string) {
		rec := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
			"name":     name,
			"email":    email,
			"password": "StrongPassword123!",
		})
		if rec.Code != http.StatusCreated {
			t.Fatalf("register %s failed: %d %s", email, rec.Code, rec.Body.String())
		}
		var resp struct {
			Data struct {
				AccessToken string `json:"access_token"`
				User        struct {
					ID string `json:"id"`
				} `json:"user"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("unmarshal register %s: %v", email, err)
		}
		return resp.Data.AccessToken, resp.Data.User.ID
	}

	tokenA, userAUUID := registerUser("Anggi", "anggi@pixo.test")
	tokenB, _ := registerUser("GML", "gml@pixo.test")
	tokenC, _ := registerUser("LateJoiner", "late@pixo.test")

	tplRec := doJSON(t, h, "GET", "/api/v1/maps/templates", tokenA, nil)
	var tplResp struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(tplRec.Body.Bytes(), &tplResp)

	spRec := doJSON(t, h, "POST", "/api/v1/spaces", tokenA, map[string]any{
		"name":     "Avatar Sync Room",
		"map_uuid": tplResp.Data[0].ID,
	})
	if spRec.Code != http.StatusCreated {
		t.Fatalf("create space failed: %d %s", spRec.Code, spRec.Body.String())
	}
	var spResp struct {
		Data struct {
			Slug       string `json:"slug"`
			InviteCode string `json:"invite_code"`
		} `json:"data"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &spResp)

	for _, tok := range []string{tokenB, tokenC} {
		jr := doJSON(t, h, "POST", "/api/v1/spaces/join-by-code", tok, map[string]string{
			"invite_code": spResp.Data.InviteCode,
		})
		if jr.Code != http.StatusOK {
			t.Fatalf("join space failed: %d %s", jr.Code, jr.Body.String())
		}
	}

	srv := httptest.NewServer(h)
	defer srv.Close()
	wsBase := "ws" + strings.TrimPrefix(srv.URL, "http")

	dialUser := func(ctx context.Context, tok string) *websocket.Conn {
		tr := doJSON(t, h, "POST", "/api/v1/auth/ws-ticket", tok, nil)
		if tr.Code != http.StatusOK {
			t.Fatalf("ws-ticket failed: %d %s", tr.Code, tr.Body.String())
		}
		var resp struct {
			Data struct {
				Ticket string `json:"ticket"`
			} `json:"data"`
		}
		_ = json.Unmarshal(tr.Body.Bytes(), &resp)
		conn, _, err := websocket.Dial(ctx, wsBase+"/ws/spaces/"+spResp.Data.Slug+"?ticket="+resp.Data.Ticket, nil)
		if err != nil {
			t.Fatalf("ws dial failed: %v", err)
		}
		return conn
	}

	waitForEvent := func(ctx context.Context, conn *websocket.Conn, wantType string, check func(json.RawMessage) bool) json.RawMessage {
		deadline := time.Now().Add(4 * time.Second)
		for time.Now().Before(deadline) {
			readCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
			_, data, err := conn.Read(readCtx)
			cancel()
			if err != nil {
				t.Fatalf("ws read waiting for %s: %v", wantType, err)
			}
			var env struct {
				Type    string          `json:"type"`
				Payload json.RawMessage `json:"payload"`
			}
			if err := json.Unmarshal(data, &env); err == nil && env.Type == wantType {
				if check == nil || check(env.Payload) {
					return env.Payload
				}
			}
		}
		t.Fatalf("timed out waiting for WS event %s", wantType)
		return nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	connA := dialUser(ctx, tokenA)
	defer connA.CloseNow()
	waitForEvent(ctx, connA, "room_state", nil)

	connB := dialUser(ctx, tokenB)
	defer connB.CloseNow()
	waitForEvent(ctx, connB, "room_state", nil)

	// 1. User A updates 2D sprite avatar, display name, and status while inside the room
	patchRec := doJSON(t, h, "PATCH", "/api/v1/users/me", tokenA, map[string]any{
		"name":        "Anggi Updated",
		"avatar_key":  "avatar_kai",
		"status":      "busy",
		"status_text": "Coding live",
	})
	if patchRec.Code != http.StatusOK {
		t.Fatalf("PATCH /api/v1/users/me failed: %d %s", patchRec.Code, patchRec.Body.String())
	}

	// Both User B (remote) and User A (self) must receive player_profile_update immediately
	checkProfile := func(raw json.RawMessage) bool {
		var p struct {
			UserUUID   string `json:"userUuid"`
			Name       string `json:"name"`
			AvatarKey  string `json:"avatarKey"`
			Status     string `json:"status"`
			StatusText string `json:"statusText"`
		}
		return json.Unmarshal(raw, &p) == nil &&
			p.UserUUID == userAUUID &&
			p.Name == "Anggi Updated" &&
			p.AvatarKey == "avatar_kai" &&
			p.Status == "busy" &&
			p.StatusText == "Coding live"
	}
	waitForEvent(ctx, connB, "player_profile_update", checkProfile)
	waitForEvent(ctx, connA, "player_profile_update", checkProfile)

	// 2. User A uploads a profile photo -> must broadcast player_profile_update with cache-busted avatarUrl
	var mpBody bytes.Buffer
	mw := multipart.NewWriter(&mpBody)
	part, _ := mw.CreateFormFile("avatar", "me.png")
	_, _ = part.Write([]byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D})
	_ = mw.Close()

	upReq := httptest.NewRequest("POST", "/api/v1/users/me/avatar", &mpBody)
	upReq.Header.Set("Content-Type", mw.FormDataContentType())
	upReq.Header.Set("Authorization", "Bearer "+tokenA)
	upRec := httptest.NewRecorder()
	h.ServeHTTP(upRec, upReq)
	if upRec.Code != http.StatusOK {
		t.Fatalf("POST /api/v1/users/me/avatar failed: %d %s", upRec.Code, upRec.Body.String())
	}

	waitForEvent(ctx, connB, "player_profile_update", func(raw json.RawMessage) bool {
		var p struct {
			UserUUID  string `json:"userUuid"`
			AvatarURL string `json:"avatarUrl"`
		}
		return json.Unmarshal(raw, &p) == nil &&
			p.UserUUID == userAUUID &&
			strings.Contains(p.AvatarURL, "/uploads/avatars/") &&
			strings.Contains(p.AvatarURL, "?v=")
	})

	// 3. User C joins afterwards -> room_state must already reflect User A's updated avatar & name
	connC := dialUser(ctx, tokenC)
	defer connC.CloseNow()
	snapRaw := waitForEvent(ctx, connC, "room_state", nil)
	if !strings.Contains(string(snapRaw), `"avatarKey":"avatar_kai"`) || !strings.Contains(string(snapRaw), `"name":"Anggi Updated"`) {
		t.Fatalf("expected late joiner room_state to have updated avatar/name, got %s", string(snapRaw))
	}
}

func TestJoinByCodeByInviteCodeOnly(t *testing.T) {
	app, _, _ := setupTestApp(t)
	h := app.Router

	regOwner := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Owner",
		"email":    "invite-owner@pixo.test",
		"password": "StrongPassword123!",
	})
	var ownerResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
		} `json:"data"`
	}
	_ = json.Unmarshal(regOwner.Body.Bytes(), &ownerResp)

	regGuest := doJSON(t, h, "POST", "/api/v1/auth/register", "", map[string]string{
		"name":     "Guest",
		"email":    "invite-guest@pixo.test",
		"password": "StrongPassword123!",
	})
	var guestResp struct {
		Data struct {
			AccessToken string `json:"access_token"`
		} `json:"data"`
	}
	_ = json.Unmarshal(regGuest.Body.Bytes(), &guestResp)

	tplRec := doJSON(t, h, "GET", "/api/v1/maps/templates", ownerResp.Data.AccessToken, nil)
	var tplResp struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	_ = json.Unmarshal(tplRec.Body.Bytes(), &tplResp)

	spRec := doJSON(t, h, "POST", "/api/v1/spaces", ownerResp.Data.AccessToken, map[string]any{
		"name":     "Room Test 3",
		"map_uuid": tplResp.Data[0].ID,
	})
	var spResp struct {
		Data struct {
			Slug       string `json:"slug"`
			InviteCode string `json:"invite_code"`
		} `json:"data"`
	}
	_ = json.Unmarshal(spRec.Body.Bytes(), &spResp)

	for _, in := range []string{spResp.Data.InviteCode, strings.ToLower(spResp.Data.InviteCode)} {
		rec := doJSON(t, h, "POST", "/api/v1/spaces/join-by-code", guestResp.Data.AccessToken, map[string]string{
			"invite_code": in,
		})
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), spResp.Data.Slug) {
			t.Fatalf("expected join-by-code with %q to succeed, got %d: %s", in, rec.Code, rec.Body.String())
		}
	}

	badRec := doJSON(t, h, "POST", "/api/v1/spaces/join-by-code", guestResp.Data.AccessToken, map[string]string{
		"invite_code": "INVALID1",
	})
	if badRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for invalid invite code, got %d: %s", badRec.Code, badRec.Body.String())
	}
}
