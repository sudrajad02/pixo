<p align="left">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/logo-horizontal-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/logo-horizontal-light.svg" />
    <img alt="Pixo — 2D Spatial Virtual Office" src="assets/brand/logo-horizontal-dark.svg" height="52" />
  </picture>
</p>

# Pixo — 2D Spatial Virtual Office

**Pixo** is a real-time 2D spatial virtual office inspired by Gather.town. Authenticated team members explore a top-down 2D office built with **Phaser 3**, communicate via **LiveKit proximity audio/video & screen share** with **selective track subscription**, meet in isolated **Private Zones**, chat globally or nearby, and collaborate on interactive **Excalidraw whiteboards**, **embedded documents**, and **custom Tiled maps**.

> Looking for logos, color tokens, and brand usage guidelines? See [doc/branding.md](doc/branding.md).

---

## Architecture Highlights

- **Strict Authentication (No Guest Mode)**: Every API endpoint, WebSocket handshake (single-use 30s ticket), and LiveKit media token requires a valid JWT (`access_token` + rotating `HttpOnly` `refresh_token` cookie).
- **Dual-ID PostgreSQL Strategy**: Internal `BIGINT` (`uint64`) primary/foreign keys for fast B-Tree joins (`json:"-"`), paired with public `UUID`s (`json:"id"`) across all REST, WebSocket, and LiveKit payloads.
- **Feature-Based Modules**:
  - Backend (`backend/internal/modules/`): `auth`, `user`, `mapdata`, `space`, `realtime`, `media`, `chat`.
  - Frontend (`frontend/src/modules/`): `auth`, `space`, `world`, `media`, `chat`, `objects` + isolated 60 FPS Phaser 3 engine (`frontend/src/game/`).
- **Real-time Multiplayer & Proximity Engine**: 20 Hz WebSocket tick room goroutines (`coder/websocket`), Euclidean distance with hysteresis (`3.5`–`4.2` tiles), and isolated Private Zones (`zoneId`).
- **Local Storage via `StorageProvider`**: Uploaded avatars, custom Tiled JSON maps, and tilesets are stored in `./uploads/` behind `StorageProvider` for effortless migration to S3/R2 later.
- **Single-Container App Docker Compose**: `docker-compose.yml` builds and runs **1 unified container (`pixo`)** serving both the React/Phaser SPA and Go API/WebSocket; external PostgreSQL and LiveKit Server are configured via `.env`.

---

## Quick Start

### 1. Configure Environment Variables
```bash
cp .env.example .env
# Edit .env with your external PostgreSQL DATABASE_URL and LiveKit credentials
```

### 2. Run with Docker Compose (1 Container)
```bash
docker compose up --build
```
- App (Frontend + API + WebSocket): `http://localhost:8080` (configurable via `APP_PORT`)
- Healthcheck: `http://localhost:8080/health`

### 3. Local Development (Without Docker)
**Backend:**
```bash
cd backend
go run ./cmd/server
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## Testing & Verification

**Backend Unit, Race & Integration Tests (SQLite in-memory):**
```bash
cd backend
go test -v -race ./...
```

**Backend Integration Tests Against PostgreSQL:**
```bash
cd backend
TEST_DATABASE_URL="postgres://postgres:postgres@127.0.0.1:5432/pixo_test?sslmode=disable" go test -v -race ./...
```

**Frontend Type Check & Production Build:**
```bash
cd frontend
npx tsc --noEmit && npm run build
```

---

## License

This project is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE.md) (<https://polyformproject.org/licenses/noncommercial/1.0.0>).

Required Notice: Copyright 2026 sudrajad02
