# Technical Architecture & Execution Plan — Pixo

**Versi:** 1.1  
**Tanggal:** 2026-12-14  
**Referensi Produk:** [prd.md](./prd.md)

---

## 1. Tech Stack & Standar Dependensi

> **Aturan Versi (Wajib):** Seluruh runtime dan library di backend maupun frontend wajib menggunakan versi **terbaru LTS / Stable** saat inisialisasi project (hindari versi alpha/beta/deprecated).

### Core Stack (Wajib)
| Komponen | Teknologi | Catatan |
| :--- | :--- | :--- |
| **Backend** | **Go (Latest Stable)**, **Gin (Latest Stable)**, **GORM (Latest Stable)** | Arsitektur **Feature-Based** dengan direktori `internal/modules/<module>` |
| **Frontend** | **Node.js (Latest LTS)**, **React (Latest Stable)**, **Vite (Latest Stable)**, **TypeScript (Latest Stable)**, **shadcn/ui (Latest)**, **Tailwind CSS (Latest Stable)** | Arsitektur **Feature-Based** dengan direktori `src/modules/<module>` |
| **Database** | **PostgreSQL (Latest Stable/LTS)** | Dijalankan terpisah (external host / managed DB / lokal di luar app compose), dihubungkan via `DATABASE_URL` |

### Supporting Stack (Pendukung — Latest Stable)
| Komponen | Teknologi | Fungsi |
| :--- | :--- | :--- |
| **2D Game Engine** | **Phaser 3 (Latest Stable)** | Rendering Tiled JSON map, sprite animasi 4 arah, collision, Y-sorting, kamera |
| **Real-time Multiplayer** | **`coder/websocket`** (atau `gorilla/websocket`, latest stable) | WebSocket Hub & Room goroutine di atas Gin (20 Hz tick broadcast) |
| **Audio / Video / Screen Share** | **LiveKit** (`livekit/server-sdk-go`, `@livekit/components-react`, `livekit-client` — latest stable) | SFU WebRTC dengan *selective track subscription* berbasis proximity & private zone (terhubung via ENV, bisa LiveKit Cloud atau server terpisah) |
| **FE State & Networking** | **Zustand**, **TanStack Query**, **Axios / Fetch**, **React Router** (all latest stable) | Zustand untuk state UI/HUD/nearby/chat; TanStack Query untuk REST API |
| **Auth & Security** | **`golang-jwt/jwt/v5`**, **`golang.org/x/crypto/bcrypt`**, **`google/uuid`**, **`go-playground/validator`** (all latest stable) | Strict JWT Auth (Access + Refresh Token), tanpa guest mode, public UUID generation |
| **File & Map Storage** | **Local Filesystem Storage** (`./uploads/`) di balik interface `StorageProvider` | Menyimpan upload gambar, tileset, dan custom map di disk lokal server (volume Docker) dulu; siap migrasi ke S3/R2 tanpa ubah kode bisnis |
| **Map Authoring** | **Tiled Map Editor (Latest Stable)** | Membuat template map JSON standar yang juga kompatibel untuk custom map |
| **Whiteboard (Fase 3)** | **Excalidraw** (`@excalidraw/excalidraw`, latest stable) | Modal papan tulis kolaboratif pada interactive object |
| **App Containerization** | **Docker Compose (App Only: `frontend` + `backend`)** | Hanya menjalankan aplikasi FE & BE; tidak menyertakan service database karena DB di-deploy terpisah |

---

## 2. Arsitektur Sistem (High-Level)

```mermaid
flowchart LR
    subgraph Compose["Docker Compose (Apps Only)"]
        subgraph Client["Frontend Container (React + Vite + TS)"]
            UI["UI / HUD (shadcn/ui + Zustand)"]
            Phaser["Phaser 3 Canvas (60fps Map & Avatars)"]
            LKClient["LiveKit Client SDK"]
        end

        subgraph Backend["Backend Container (Go + Gin + GORM)"]
            REST["REST API (Module Handlers)"]
            WSHub["WebSocket Hub & Room Engine (20 Hz)"]
            AuthMW["JWT Auth Middleware"]
            LocalFS["Local Storage Volume (./uploads)"]
        end
    end

    subgraph External["External Services (Deployed Separately via ENV)"]
        PG["PostgreSQL (External DB)"]
        LKServer["LiveKit Media Server (Cloud / Separate Host)"]
    end

    UI -->|"HTTPS REST + Bearer JWT"| AuthMW
    AuthMW --> REST
    Phaser <-->|"Event Bus"| UI
    UI <-->|"WSS + Ticket"| WSHub
    Phaser <-->|"Position & Zone Events"| WSHub
    LKClient <-->|"WebRTC Audio/Video/Screen"| LKServer

    REST -->|"DATABASE_URL"| PG
    REST -->|"Save / Serve Files"| LocalFS
    REST -->|"Generate Room Token"| LKServer
    WSHub --> PG
```

### Prinsip Pemisahan Tanggung Jawab
1. **Go Gin Server** menjadi *single source of truth* untuk autentikasi, hak akses space, posisi avatar, deteksi proximity/private zone, upload file lokal, dan distribusi token LiveKit.
2. **Docker Compose hanya untuk Apps (`frontend` & `backend`)** — seluruh dependency stateful eksternal (PostgreSQL, LiveKit, dan Redis jika nanti dipakai) dikonfigurasi murni melalui environment variables sehingga fleksibel di-deploy di server/managed service terpisah.
3. **LiveKit Server** menangani 100% lalu lintas media WebRTC (audio, video, screen share) sehingga server Go tetap sangat ringan.
4. **Phaser 3** menangani game loop 60 FPS di browser; **React + Zustand** tidak pernah menyimpan koordinat `(x, y)` per-frame agar tidak terjadi re-render berlebihan.

---

## 3. Struktur Direktori (Feature-Based menggunakan `modules`)

### Root Workspace
```text
pixo/
├── backend/                  # Go + Gin + GORM (Dockerfile included)
├── frontend/                 # React + Vite + TS + shadcn/ui + Tailwind (Dockerfile included)
├── assets/                   # Sumber Tiled maps (.tmj/.json) & tilesets template
├── uploads/                  # Local storage hasil upload gambar/map (mounted ke backend container, .gitignored)
├── docker-compose.yml        # Hanya menjalankan service frontend & backend (tanpa DB)
├── .env.example              # Konfigurasi DATABASE_URL, JWT, LIVEKIT, UPLOAD_DIR, dll.
├── prd.md
└── plan.md
```

### 3.1 Backend Feature-Based (`backend/internal/modules/`)
Setiap modul di `internal/modules/<module>/` bersifat *self-contained* dengan pemisahan layer yang konsisten (`model.go`, `dto.go`, `repository.go`, `service.go`, `handler.go`, `routes.go`):

```text
backend/
├── cmd/
│   └── server/
│       └── main.go               # Bootstrap config, DB, storage, router, WS hub, graceful shutdown
├── internal/
│   ├── config/
│   │   └── config.go             # Load env (DATABASE_URL, JWT, LiveKit, CORS, UPLOAD_DIR)
│   ├── platform/                 # Shared infrastructure (lintas module)
│   │   ├── database/
│   │   │   ├── postgres.go       # Koneksi GORM ke PostgreSQL eksternal + migrasi
│   │   │   └── seed.go           # Seed template maps awal ke tabel maps
│   │   ├── jwt/
│   │   │   └── jwt.go            # Sign & verify Access/Refresh token (pakai user UUID di claims)
│   │   ├── livekit/
│   │   │   └── client.go         # Wrapper livekit/server-sdk-go
│   │   ├── storage/
│   │   │   ├── storage.go        # Interface StorageProvider (Save, Delete, PublicURL)
│   │   │   └── local.go          # Implementasi penyimpanan lokal ke ./uploads/
│   │   ├── middleware/
│   │   │   ├── auth.go           # RequireAuth middleware (ekstrak userID & userUUID ke context)
│   │   │   ├── cors.go
│   │   │   └── logger.go
│   │   └── response/
│   │       └── response.go       # Standar JSON response & error formatting
│   └── modules/
│       ├── auth/                 # Register, Login, Refresh Token, Logout, WS Ticket
│       │   ├── model.go          # RefreshToken model
│       │   ├── dto.go
│       │   ├── repository.go
│       │   ├── service.go
│       │   ├── handler.go
│       │   └── routes.go
│       ├── user/                 # Profile, Update Avatar (preset / upload lokal), Presence Status
│       │   ├── model.go          # User model
│       │   ├── dto.go
│       │   ├── repository.go
│       │   ├── service.go
│       │   ├── handler.go
│       │   └── routes.go
│       ├── mapdata/              # Template Maps & Custom Maps (upload lokal + validator)
│       │   ├── model.go          # Map & MapObject model
│       │   ├── dto.go
│       │   ├── validator.go      # Validasi struktur layer Tiled JSON & ekstensi gambar
│       │   ├── repository.go
│       │   ├── service.go
│       │   ├── handler.go
│       │   └── routes.go
│       ├── space/                # CRUD Space, Invite Code, Space Members
│       │   ├── model.go          # Space & SpaceMember model
│       │   ├── dto.go
│       │   ├── repository.go
│       │   ├── service.go
│       │   ├── handler.go
│       │   └── routes.go
│       ├── realtime/             # WebSocket Hub, Room Goroutine, Proximity Engine
│       │   ├── hub.go            # Registry room aktif (key: spaceID internal / spaceUUID)
│       │   ├── room.go           # 1 goroutine per space, 20 Hz tick broadcast
│       │   ├── client.go         # readPump & writePump goroutine
│       │   ├── proximity.go      # Kalkulasi radius Euclidean & private zone matching
│       │   ├── protocol.go       # Struct pesan WS (hanya ekspos UUID, bukan int ID)
│       │   ├── handler.go        # WS upgrade handler (wajib ticket JWT valid)
│       │   └── routes.go
│       ├── media/                # LiveKit Token Issuance & Access Check
│       │   ├── dto.go
│       │   ├── service.go
│       │   ├── handler.go
│       │   └── routes.go
│       └── chat/                 # Global & Nearby Chat Persistence + History
│           ├── model.go          # Message model
│           ├── dto.go
│           ├── repository.go
│           ├── service.go
│           ├── handler.go
│           └── routes.go
├── Dockerfile
├── go.mod
└── go.sum
```

### 3.2 Frontend Feature-Based (`frontend/src/modules/`)
```text
frontend/
├── public/
│   └── assets/
│       ├── maps/                 # Template map JSON & tileset PNG bawaan
│       └── sprites/              # Preset character spritesheets (4 arah)
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── router.tsx            # ProtectedRoute (redirect ke /login jika belum auth)
│   │   └── providers.tsx         # TanStack QueryClientProvider, Toaster
│   ├── components/
│   │   └── ui/                   # Komponen shadcn/ui (Button, Dialog, Input, Sheet, dll.)
│   ├── lib/
│   │   ├── api.ts                # HTTP client + interceptor auto-refresh JWT
│   │   ├── ws.ts                 # WebSocket client + auto-reconnect + heartbeat
│   │   ├── eventBus.ts           # Typed bridge antara Phaser 3 <-> React
│   │   └── utils.ts
│   ├── game/                     # Engine Phaser 3 (terisolasi dari React render cycle)
│   │   ├── config.ts             # Konfigurasi Phaser Game
│   │   ├── scenes/
│   │   │   ├── BootScene.ts      # Load tileset, map JSON, character sprites
│   │   │   └── WorldScene.ts     # Render map, collision, input WASD, Y-sorting, remote lerp
│   │   ├── entities/
│   │   │   ├── LocalPlayer.ts
│   │   │   └── RemotePlayer.ts   # Interpolasi posisi + label nama + indikator status
│   │   └── managers/
│   │       ├── ZoneManager.ts    # Deteksi masuk/keluar private zone & spawn
│   │       └── ObjectManager.ts  # Deteksi interaksi objek (prompt tekan E)
│   └── modules/
│       ├── auth/                 # LoginPage, RegisterPage, authStore, authApi
│       ├── space/                # DashboardPage, CreateSpaceModal, MapTemplatePicker, spaceApi
│       ├── world/                # SpacePage, PreJoinLobby, WorldCanvas, HUDToolbar, Minimap
│       ├── media/                # LiveKitProvider, ProximityVideoBar, SpotlightView, MediaControls
│       ├── chat/                 # ChatPanel (Global & Nearby tabs), ParticipantList
│       └── objects/              # InteractiveObjectModal (EmbedView, ExcalidrawWhiteboard)
├── Dockerfile
├── index.html
├── package.json
├── tailwind.config.ts
└── vite.config.ts
```

---

## 4. Desain Database PostgreSQL (GORM) — Dual-ID Strategy

### 4.1 Entity Relationship Diagram (ERD)
Seluruh Primary Key (`id`) dan Foreign Key menggunakan **`BIGINT` (`BIGSERIAL` / Auto-Increment)** untuk kecepatan `JOIN`, `WHERE`, dan efisiensi B-Tree index, sementara seluruh entitas publik memiliki kolom **`uuid`** (`UUID UNIQUE NOT NULL`) yang digunakan untuk komunikasi API, WebSocket, URL, dan LiveKit agar integer `id` internal tidak pernah terekspos ke FE.

```mermaid
erDiagram
    USERS ||--o{ REFRESH_TOKENS : has
    USERS ||--o{ SPACES : owns
    USERS ||--o{ SPACE_MEMBERS : joins
    USERS ||--o{ MAPS : creates_custom
    USERS ||--o{ MESSAGES : sends
    MAPS ||--o{ SPACES : used_by
    MAPS ||--o{ MAP_OBJECTS : contains
    SPACES ||--o{ SPACE_MEMBERS : has
    SPACES ||--o{ MESSAGES : has

    USERS {
        bigint id PK
        uuid uuid UK
        string name
        string email UK
        string password_hash
        string avatar_key
        string avatar_url
        string status
        string status_text
        timestamp created_at
        timestamp updated_at
    }

    REFRESH_TOKENS {
        bigint id PK
        bigint user_id FK
        string token_hash UK
        timestamp expires_at
        timestamp revoked_at
        timestamp created_at
    }

    MAPS {
        bigint id PK
        uuid uuid UK
        string name
        string slug UK
        string description
        string thumbnail_url
        boolean is_template
        bigint owner_id FK
        jsonb tilemap_json
        jsonb tileset_assets
        int width_tiles
        int height_tiles
        int tile_size
        int version
        timestamp created_at
        timestamp updated_at
    }

    SPACES {
        bigint id PK
        uuid uuid UK
        string name
        string slug UK
        string invite_code UK
        bigint owner_id FK
        bigint map_id FK
        int max_participants
        jsonb settings_json
        timestamp created_at
        timestamp updated_at
    }

    SPACE_MEMBERS {
        bigint id PK
        bigint space_id FK
        bigint user_id FK
        string role
        timestamp last_seen_at
        timestamp joined_at
    }

    MAP_OBJECTS {
        bigint id PK
        uuid uuid UK
        bigint map_id FK
        string object_type
        string label
        int tile_x
        int tile_y
        int width_tiles
        int height_tiles
        jsonb config_json
        timestamp created_at
    }

    MESSAGES {
        bigint id PK
        uuid uuid UK
        bigint space_id FK
        bigint sender_id FK
        string scope
        string zone_id
        text content
        timestamp created_at
    }
```

### 4.2 Pola Implementasi Dual-ID di GORM
Setiap model yang terekspos ke FE mengikuti pola berikut:
```go
type BasePublicModel struct {
    ID        uint64    `gorm:"primaryKey;autoIncrement" json:"-"`
    UUID      uuid.UUID `gorm:"type:uuid;uniqueIndex;not null" json:"id"`
    CreatedAt time.Time `json:"created_at"`
    UpdatedAt time.Time `json:"updated_at"`
}

func (b *BasePublicModel) BeforeCreate(tx *gorm.DB) error {
    if b.UUID == uuid.Nil {
        b.UUID = uuid.New()
    }
    return nil
}
```
- **Di Database**: `JOIN spaces ON spaces.map_id = maps.id` dan `WHERE messages.space_id = ?` selalu pakai `BIGINT` yang kecil (8 byte) dan berurutan (*sequential index*).
- **Di API / JSON / WebSocket / LiveKit**: field `ID` (`uint64`) diberi tag `json:"-"` sehingga tidak pernah muncul di response. FE hanya mengenal `UUID` (dikirim sebagai field `"id"` di DTO response dan dipakai di URL parameter seperti `/api/v1/maps/:uuid`).

### 4.3 Strategi Local Storage & Ekstensibilitas Map
- **Template Map (Fase 1–3)**: Kolom `is_template = true` (`owner_id = NULL`), `tilemap_json` menyimpan Tiled JSON, dan `tileset_assets` menunjuk ke asset template (`/assets/maps/...`).
- **Upload Lokal (Gambar / Avatar / Custom Map di Fase 4)**:
  - File diunggah ke server Go dan disimpan di direktori lokal `UPLOAD_DIR` (default `./uploads/`):
    - `./uploads/avatars/<uuid>.<ext>`
    - `./uploads/maps/<map_uuid>/tilesets/<file>.png`
    - `./uploads/maps/<map_uuid>/thumbnail.<ext>`
  - Di-serve melalui route Go Gin (`GET /uploads/*filepath`) dengan validasi MIME type, batas ukuran file, dan pencegahan *path traversal*.
  - Semua operasi simpan/hapus file melalui interface `StorageProvider` di `internal/platform/storage/storage.go` agar migrasi ke S3 / Cloudflare R2 di masa depan cukup mengganti implementasinya saja.

---

## 5. Desain Autentikasi (Strict Auth — Tanpa Guest Mode)

1. **Register (`POST /api/v1/auth/register`)**: Validasi input, cek keunikan email, hash password dengan `bcrypt` (cost 12), simpan user (`id` auto-increment + `uuid` baru), keluarkan Access Token + Refresh Token.
2. **Login (`POST /api/v1/auth/login`)**: Verifikasi email & password, simpan hash Refresh Token di tabel `refresh_tokens` (mengacu ke `user_id` internal `BIGINT`), kirim:
   - `access_token` (JWT, TTL 15 menit, `sub = user.UUID`) di JSON body.
   - `refresh_token` di `HttpOnly`, `Secure` (prod), `SameSite=Lax` cookie (TTL 7 hari) dengan rotasi token setiap refresh.
3. **Proteksi REST API**: Seluruh endpoint selain `/auth/register`, `/auth/login`, `/auth/refresh`, `/health`, dan static `/uploads/...` wajib melewati middleware `RequireAuth` yang me-resolve `user.UUID` → menyimpan `userID (uint64)` dan `userUUID (string)` di `gin.Context`.
4. **Proteksi WebSocket (`/ws/spaces/:slug`)**:
   - Client meminta *short-lived WS ticket* (`POST /api/v1/auth/ws-ticket`, TTL 30 detik, single-use) menggunakan Bearer JWT, lalu membuka koneksi `wss://.../ws/spaces/:slug?ticket=<ticket>`.
   - Koneksi tanpa ticket valid langsung ditolak dengan `401 Unauthorized` sebelum WebSocket upgrade.
5. **Proteksi LiveKit Token (`POST /api/v1/spaces/:slug/media-token`)**: Wajib terautentikasi & punya akses ke space sebelum server menerbitkan token LiveKit dengan `identity = user.UUID` dan `roomName = space.UUID`.

---

## 6. Kontrak REST API

> Catatan: Seluruh parameter `:uuid` dan field `"id"` pada JSON request/response menggunakan **UUID publik**, bukan integer `id` internal.

| Module | Method & Path | Auth | Deskripsi |
| :--- | :--- | :---: | :--- |
| **Auth** | `POST /api/v1/auth/register` | Public | Daftar akun baru |
| **Auth** | `POST /api/v1/auth/login` | Public | Login & set refresh cookie |
| **Auth** | `POST /api/v1/auth/refresh` | Cookie | Rotasi refresh token & dapat access token baru |
| **Auth** | `POST /api/v1/auth/logout` | JWT | Revoke refresh token |
| **Auth** | `POST /api/v1/auth/ws-ticket` | JWT | Minta single-use ticket (30s) untuk koneksi WebSocket |
| **User** | `GET /api/v1/users/me` | JWT | Ambil profil & avatar user saat ini |
| **User** | `PATCH /api/v1/users/me` | JWT | Update nama, `avatar_key`, status |
| **User** | `POST /api/v1/users/me/avatar` | JWT | Upload gambar avatar ke local storage (`./uploads/avatars`) |
| **Map** | `GET /api/v1/maps/templates` | JWT | List semua template map yang tersedia |
| **Map** | `GET /api/v1/maps/:uuid` | JWT | Ambil detail map (JSON tilemap + `map_objects`) |
| **Map** | `POST /api/v1/maps/custom` | JWT | *(Fase 4)* Upload custom Tiled JSON + tileset ke local storage |
| **Space** | `GET /api/v1/spaces` | JWT | List space milik user / yang pernah diikuti + online count |
| **Space** | `POST /api/v1/spaces` | JWT | Buat space baru dengan `map_uuid` (template/custom) |
| **Space** | `GET /api/v1/spaces/:slug` | JWT | Detail space + metadata map + daftar member |
| **Space** | `POST /api/v1/spaces/join-by-code` | JWT | Join space menggunakan invite code |
| **Space** | `PATCH /api/v1/spaces/:slug` | JWT (Owner) | Update nama space, ganti map, atau settings |
| **Space** | `DELETE /api/v1/spaces/:slug` | JWT (Owner) | Hapus space |
| **Media** | `POST /api/v1/spaces/:slug/media-token` | JWT | Generate LiveKit JWT token untuk masuk room media |
| **Chat** | `GET /api/v1/spaces/:slug/messages` | JWT | Ambil riwayat chat global (paginated) |

---

## 7. Desain Real-time Multiplayer & Proximity Engine

### 7.1 Arsitektur Concurrency WebSocket (Go)
- **`Hub`**: Menyimpan `map[uint64]*Room` (di-index dengan `spaceID` internal agar lookup cepat) dilindungi `sync.RWMutex`. Membuat `Room` secara *lazy* saat user pertama masuk dan membersihkannya saat room kosong.
- **`Room` (1 goroutine per space aktif)**:
  - Memegang seluruh state player (`map[string]*PlayerState` berbasis `userUUID`), sehingga tidak ada *data race* pada state ruangan.
  - Menerima event via Go channels (`register`, `unregister`, `inboundMsg`).
  - Menjalankan `time.NewTicker(50 * time.Millisecond)` (**20 Hz**): hanya membroadcast delta posisi player yang bergerak (`dirty = true`) dalam satu batch `players_delta`.
- **`Client` (2 goroutine per koneksi)**: `readPump` (baca pesan dari browser + rate limit + validasi) dan `writePump` (kirim pesan + ping/pong heartbeat tiap 30 detik).

### 7.2 Protokol Event WebSocket (JSON)

#### Client → Server
| Type | Payload | Keterangan |
| :--- | :--- | :--- |
| `player_move` | `{ x, y, dir, moving, zoneId }` | Dikirim saat avatar bergerak (dibatasi ~20 Hz di client) |
| `player_status` | `{ status, statusText, micOn, camOn }` | Update indikator di atas avatar & participant list |
| `chat_send` | `{ scope: "global" \| "nearby", content }` | Kirim pesan global atau hanya ke peer dalam cluster proximity/zone |
| `emote` | `{ emoteId }` | Broadcast reaksi sementara di atas avatar |

#### Server → Client
| Type | Payload | Keterangan |
| :--- | :--- | :--- |
| `room_state` | `{ selfUuid, players: [...], mapVersion }` | Snapshot awal semua player online saat baru join |
| `player_joined` | `{ userUuid, name, avatarKey, x, y, dir, status }` | Player baru masuk space |
| `player_left` | `{ userUuid }` | Player keluar/terputus |
| `players_delta` | `{ updates: [{ userUuid, x, y, dir, moving, zoneId }] }` | Batch update posisi (dikirim tiap tick 50 ms jika ada perubahan) |
| `proximity_update` | `{ peerUuids: [...], activeZoneId }` | Daftar `userUuid` yang harus disubscribe audio/video-nya di LiveKit |
| `chat_message` | `{ id, senderUuid, senderName, scope, content, createdAt }` | Pesan chat masuk (`id` adalah UUID pesan) |
| `emote_broadcast` | `{ userUuid, emoteId }` | Tampilkan animasi emote di atas avatar |

### 7.3 Algoritma Proximity & Private Zone + LiveKit
Perhitungan proximity dilakukan di **server (`internal/modules/realtime/proximity.go`)** agar konsisten antara audio/video LiveKit dan *Nearby Chat*:

1. **Jika `player.zoneId != ""` (berada di Private Zone)**:
   - `peers` = semua player lain di room yang memiliki `zoneId` yang **sama**.
   - Player di luar zona tidak dimasukkan meskipun jarak fisiknya dekat di balik tembok.
2. **Jika `player.zoneId == ""` (berada di Open Area)**:
   - `peers` = semua player lain yang juga berada di `zoneId == ""` dengan jarak Euclidean:
     $$\sqrt{(x_1 - x_2)^2 + (y_1 - y_2)^2} \le R_{\text{proximity}}$$
   - Gunakan **hysteresis** (*connect radius* = `3.5 tile`, *disconnect radius* = `4.2 tile`) supaya video tidak berkedip nyala-mati saat berdiri tepat di batas radius.
3. Jika daftar `peerUuids` suatu player berubah, server langsung mengirim event `proximity_update` ke player tersebut.
4. **Di Frontend (LiveKit Selective Subscription)**:
   - Saat join space, client terhubung ke LiveKit Room (`roomName = space.UUID`) dengan opsi `autoSubscribe: false`.
   - Saat `proximity_update` datang, client melakukan `publication.setSubscribed(true)` hanya untuk participant yang `identity`-nya ada di `peerUuids`, dan `setSubscribed(false)` untuk sisanya.

```mermaid
sequenceDiagram
    participant U as Frontend (Phaser + LiveKit)
    participant API as Go Gin REST
    participant WS as Go WS Room (20 Hz)
    participant LK as LiveKit SFU

    U->>API: POST /spaces/:slug/media-token (Bearer JWT)
    API-->>U: LiveKit Token (identity = user.UUID)
    U->>LK: Connect Room (autoSubscribe: false)
    U->>API: POST /auth/ws-ticket (Bearer JWT)
    API-->>U: Single-use WS Ticket
    U->>WS: Upgrade /ws/spaces/:slug?ticket=...
    WS-->>U: room_state (all online players)

    loop Saat Avatar Bergerak
        U->>WS: player_move (x, y, dir, zoneId)
        WS-->>U: players_delta (batch 20 Hz)
        WS-->>U: proximity_update (peerUuids, activeZoneId)
        U->>LK: setSubscribed(true/false) sesuai peerUuids
    end
```

---

## 8. Standar Template Map & Jalur Ekspansi Custom Map (Local Storage)

Agar template map (Fase 1–3) dan custom map (Fase 4) memakai satu pipeline yang sama di Phaser 3, semua file map mengikuti konvensi layer **Tiled JSON (`.tmj` / `.json`)**:

| Nama Layer | Tipe Tiled | Fungsi |
| :--- | :--- | :--- |
| `floor` | Tile Layer | Lantai, karpet, jalan (render paling bawah) |
| `walls` | Tile Layer | Dinding & partisi ruangan |
| `furniture_below` | Tile Layer | Meja, kursi, dekorasi di bawah/sejajar avatar |
| `furniture_above` | Tile Layer | Bagian atas pintu/pohon/atap (depth > avatar agar avatar bisa lewat di belakangnya) |
| `collisions` | Tile Layer / Property `collides: true` | Area yang tidak bisa dilalui avatar |
| `zones` | Object Layer | Poligon/kotak dengan property `zoneId` & `zoneName` (Private Zones) |
| `spawns` | Object Layer | Titik muncul default (`spawn`) saat user masuk space |
| `objects` | Object Layer | Titik objek interaktif (`whiteboard`, `embed`, `portal`) |

**Jalur ke Custom Map (Fase 4):**
- Backend menyediakan validator (`internal/modules/mapdata/validator.go`) yang memeriksa keberadaan layer wajib (`floor`, `collisions`, `spawns`) sebelum menyimpan custom map JSON ke tabel `maps` (`is_template = false`).
- Gambar tileset PNG & thumbnail disimpan terlebih dahulu di **Local Storage** (`./uploads/maps/<map_uuid>/...`) melalui `StorageProvider`, sehingga tidak memerlukan object storage eksternal saat ini tetapi tetap siap migrasi ke S3/R2 kapan pun dibutuhkan.

---

## 9. Setup Docker Compose (App Only)

`docker-compose.yml` dirancang khusus hanya menjalankan aplikasi **FE** dan **BE** (tanpa container database):

```yaml
services:
  backend:
    build: ./backend
    ports:
      - "${BACKEND_PORT:-8080}:8080"
    env_file:
      - .env
    volumes:
      - ./uploads:/app/uploads
    restart: unless-stopped

  frontend:
    build:
      context: ./frontend
      args:
        VITE_API_URL: ${VITE_API_URL:-http://localhost:8080/api/v1}
        VITE_WS_URL: ${VITE_WS_URL:-ws://localhost:8080/ws}
        VITE_LIVEKIT_URL: ${VITE_LIVEKIT_URL}
    ports:
      - "${FRONTEND_PORT:-5173}:80"
    depends_on:
      - backend
    restart: unless-stopped
```

**Environment Variables Eksternal (`.env`):**
- `DATABASE_URL` → koneksi PostgreSQL yang berjalan di host/server terpisah.
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` → koneksi LiveKit Cloud atau server LiveKit terpisah.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` → secret penandatanganan token.
- `UPLOAD_DIR=./uploads` → path penyimpanan lokal untuk gambar & custom map.

---

## 10. Roadmap Eksekusi Bertahap

### Phase 0: Project Setup, App Container & Strict Authentication
- [ ] Inisialisasi `backend/` dengan **Go latest stable**, Gin, GORM, config loader, `StorageProvider` lokal, dan struktur `internal/modules/`.
- [ ] Inisialisasi `frontend/` dengan **Node LTS + Vite + React + TypeScript + Tailwind CSS + shadcn/ui** (semua versi latest stable) dan struktur `src/modules/`.
- [ ] Buat `Dockerfile` untuk `backend/` & `frontend/`, `docker-compose.yml` (khusus apps FE & BE + volume `./uploads`), dan `.env.example`.
- [ ] Implementasi penuh modul `auth` & `user` dengan Dual-ID (`uint64` PK internal + `UUID` publik), Register, Login, Refresh Token Cookie, Logout, `RequireAuth` middleware, WS ticket endpoint.
- [ ] Implementasi UI `/login`, `/register`, `ProtectedRoute`, dan halaman profil/pemilihan avatar dasar.
- **Definition of Done (DoD):** `docker compose up --build` menjalankan FE & BE yang terhubung ke PostgreSQL eksternal; user bisa Sign Up, Login, Refresh halaman tanpa logout; tidak ada integer ID internal yang terekspos di JSON response; akses tanpa token selalu ditolak `401`.

### Phase 1: Space Management, Template Map & Real-time 2D World
- [ ] Siapkan 1–2 **template map** Tiled JSON + tileset kantor 2D + 2–4 preset spritesheet karakter 4 arah; seed ke tabel `maps`.
- [ ] Implementasi modul `mapdata` & `space` (Dashboard spaces, Create Space dari template map, Invite Code/Link).
- [ ] Implementasi modul `realtime` (WebSocket Hub, Room goroutine, 20 Hz tick broadcast, `room_state`, `player_joined`, `players_delta`, `player_left`).
- [ ] Implementasi Phaser 3 (`BootScene`, `WorldScene`, `LocalPlayer`, `RemotePlayer` dengan *lerp* interpolasi, collision, Y-sorting, kamera follow, label nama).
- **Definition of Done (DoD):** Dua akun berbeda di 2 browser dapat login, masuk space yang sama, berjalan mengelilingi template map tanpa menembus tembok, dan melihat pergerakan satu sama lain secara mulus real-time.

### Phase 2: Proximity Audio/Video, Private Zones & Screen Share
- [ ] Implementasi modul `media` (`POST /spaces/:slug/media-token` dengan `livekit/server-sdk-go`, `identity = user.UUID`).
- [ ] Implementasi `proximity.go` di WebSocket Room (Euclidean radius + hysteresis + Private Zone matching) → kirim `proximity_update`.
- [ ] Implementasi **Pre-Join Lobby** (preview kamera/mic + pilih device) sebelum masuk space.
- [ ] Integrasi LiveKit di Frontend (`autoSubscribe: false` + selective subscribe/unsubscribe sesuai `proximity_update`).
- [ ] Implementasi HUD bawah (Mic, Camera, Screen Share, Leave), bubble video atas, indikator nama Private Zone aktif, dan Spotlight View untuk screen share.
- **Definition of Done (DoD):** Saat 2 avatar mendekat (atau masuk Meeting Room/Private Zone yang sama), audio & video otomatis nyambung; saat menjauh atau keluar zona, koneksi media otomatis terputus.

### Phase 3: Chat, Social Presence & Interactive Objects
- [ ] Implementasi modul `chat` (simpan pesan global ke PostgreSQL + broadcast real-time Global & Nearby Chat via WebSocket).
- [ ] Implementasi sidebar **Chat Panel** (tab Global & Nearby) dan **Online Participant List** (status + lokasi zona + tombol *Locate*).
- [ ] Implementasi quick **Emotes** & custom status text di atas avatar.
- [ ] Implementasi **Interactive Objects** (tekan `E` dekat objek): modal **Embed Link/Document** dan **Collaborative Whiteboard** (Excalidraw).
- [ ] Implementasi **Minimap** dan kustomisasi/upload avatar lokal dari dalam HUD.
- **Definition of Done (DoD):** Tim dapat mengobrol via Global & Nearby chat, membuka whiteboard/embed dari objek di peta, dan melihat status/emote rekan secara real-time.

### Phase 4: Custom Map Upload (Local Storage), In-App Map Editor & Production Readiness
- [ ] Implementasi endpoint `POST /api/v1/maps/custom` + validator layer Tiled JSON + simpan file tileset/thumbnail ke **Local Storage** (`./uploads/maps/`) melalui `StorageProvider`.
- [ ] UI pemilihan & upload Custom Map saat membuat/mengedit Space.
- [ ] Implementasi **In-App Object Placement Editor** bagi owner space (tambah/geser/hapus objek interaktif seperti whiteboard & embed di atas map).
- [ ] Hardening produksi: rate limiting, structured logging (`slog`), graceful shutdown WS rooms, Redis adapter (opsional jika scale > 1 instance backend), CI test pipeline.
- **Definition of Done (DoD):** Owner space dapat mengunggah custom map Tiled JSON & gambar tileset ke penyimpanan lokal atau menambahkan objek interaktif langsung di dalam aplikasi dan langsung dimainkan bersama tim.

---

## 11. Strategi Testing & Verifikasi

| Jenis Tes | Cakupan | Tools |
| :--- | :--- | :--- |
| **Backend Unit Test** | Service logic (`auth`, `space`, `mapdata/validator`, `storage/local`), algoritma `proximity.go` (Euclidean, hysteresis, isolasi private zone), verifikasi integer `ID` tidak terserialisasi ke JSON | `go test ./...` |
| **Backend Integration Test** | REST API (Gin `httptest`), GORM + PostgreSQL test DB (Dual-ID join & UUID lookup), WebSocket Hub join/move/leave | `go test -race ./...` |
| **Frontend Type & Build Check** | Strict TypeScript checking, Vite production bundle | `tsc --noEmit`, `npm run build` |
| **End-to-End / Multi-client Manual Test** | 2+ browser profile (2 akun berbeda): register/login, invite link redirect, movement sync, proximity audio/video, private zone isolation, upload lokal, reconnect | Chrome + Firefox / Incognito |
