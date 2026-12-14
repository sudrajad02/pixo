# Product Requirements Document (PRD) — Pixo

**Versi:** 1.0  
**Tanggal:** 2026-12-14  
**Status:** Draft Final (Siap Eksekusi)  
**Nama Produk:** Pixo — 2D Spatial Virtual Office

---

## 1. Ringkasan Eksekutif & Visi Produk

**Pixo** adalah aplikasi web *virtual office* 2D berbasis ruang (*spatial*) seperti Gather.town yang menggabungkan pengalaman eksplorasi peta 2D *top-down* dengan komunikasi audio, video, screen share, dan kolaborasi secara *real-time*.

### Masalah yang Diselesaikan
- Rapat online konvensional (Zoom/Google Meet) terasa kaku, penuh jadwal, dan menghilangkan interaksi spontan layaknya bekerja di kantor fisik.
- Tim remote kesulitan mengetahui siapa yang sedang aktif, sedang berdiskusi, atau bisa langsung diajak mengobrol singkat tanpa membuat link meeting baru.

### Visi Produk
Menghadirkan ruang kerja digital 2D yang ringan, responsif, dan menyenangkan di mana anggota tim yang sudah terautentikasi dapat berjalan bebas di kantor virtual, mengobrol secara alami cukup dengan mendekatkan avatar (*proximity audio/video*), mengadakan rapat tertutup di *private zone*, serta berkolaborasi melalui objek interaktif.

---

## 2. Target Pengguna & Persona

| Persona | Deskripsi | Kebutuhan Utama |
| :--- | :--- | :--- |
| **Remote Team Member** | Engineer, designer, atau staf remote yang bekerja harian bersama tim. | Bisa langsung bergabung ke kantor virtual, melihat kehadiran rekan tim, dan mengobrol cepat tanpa buat link meeting. |
| **Team Lead / Space Admin** | Pengelola tim atau pemilik *space* kantor virtual. | Bisa membuat space dari template map, mengatur akses/undangan anggota, dan mengelola ruangan (termasuk menambah/custom map di fase lanjutan). |
| **Event / Community Host** | Penyelenggara workshop, sesi mentoring, atau coworking online. | Membutuhkan *private zones* untuk breakout room, chat global/nearby, dan objek interaktif seperti papan tulis atau link presentasi. |

---

## 3. Aturan Produk Utama (Product Constraints)

1. **Wajib Autentikasi (No Guest Mode)**: Semua pengguna **wajib melakukan Sign Up / Login terlebih dahulu** sebelum dapat mengakses dashboard, bergabung ke *space*, terhubung ke WebSocket ruangan, maupun mengakses stream audio/video.
2. **Template Map di Awal, Extensible untuk Custom Map**: Pada fase awal (MVP), pengguna membuat *space* menggunakan pilihan **template map** siap pakai (berbasis Tiled JSON). Namun, struktur data dan sistem map harus dirancang sejak awal agar nantinya mendukung penambahan/upload **custom map** serta **in-app map editor**.
3. **Berbasis Web Desktop**: Fokus utama pada browser desktop modern (Chrome, Edge, Firefox, Safari) dengan kontrol keyboard (`WASD` / Arrow keys) dan mouse.

---

## 4. Core User Flows

### 4.1 Registrasi, Login & Setup Profil
1. Pengguna membuka Pixo dan diarahkan ke halaman Login / Sign Up.
2. Pengguna mendaftar dengan `name`, `email`, dan `password` (atau login jika sudah punya akun).
3. Setelah login pertama kali, pengguna dapat memilih/mengatur tampilan avatar default dan nama tampilan.
4. Pengguna masuk ke **Dashboard Spaces** (daftar space yang dimiliki atau diikuti).

### 4.2 Membuat & Bergabung ke Space
1. Pengguna klik **Create Space**, mengisi nama space, memilih **template map** (misal: *Startup Office*, *Cozy Lounge*), lalu menyimpan.
2. Sistem menghasilkan URL undangan unik (`/space/:slug` atau invite code).
3. Rekan tim yang membuka URL undangan:
   - Jika belum login → diarahkan ke halaman Login/Sign Up terlebih dahulu, lalu otomatis diarahkan kembali (*redirect*) ke space tujuan setelah berhasil masuk.
   - Jika sudah login → masuk ke layar **Pre-Join Lobby** untuk cek preview kamera, mikrofon, dan avatar, lalu klik **Join Space**.

### 4.3 Navigasi 2D & Proximity Audio/Video
1. Avatar pengguna muncul di *spawn point* pada peta 2D.
2. Pengguna menggerakkan avatar menggunakan `WASD` atau tombol panah; gerakan tidak bisa menembus dinding/furnitur (*collision*) dan tersinkronisasi *real-time* ke pengguna lain.
3. Saat dua atau lebih avatar berada dalam radius interaksi (**Proximity Radius**, misal 3–4 tile):
   - Koneksi audio & video otomatis aktif di antara mereka.
   - Bubble video muncul di bagian atas layar (HUD).
   - Saat avatar menjauh keluar radius, koneksi audio/video otomatis terputus.

### 4.4 Private Zone (Ruang Rapat Tertutup)
1. Peta memiliki area khusus bertanda *private zone* (misal: *Meeting Room A*, *Quiet Booth 1*).
2. Saat avatar melangkah masuk ke dalam *private zone*:
   - HUD menampilkan indikator nama zona aktif.
   - Audio & video terhubung dengan **semua pengguna di dalam zona yang sama**, terlepas dari jarak tile di dalam zona tersebut.
   - Pengguna di luar zona tidak dapat mendengar atau melihat video dari dalam zona, begitu juga sebaliknya.

### 4.5 Interaksi Objek & Kolaborasi
1. Saat avatar berada di dekat objek interaktif (misal: papan tulis / whiteboard, TV presentasi, papan pengumuman), muncul prompt kecil di layar (misal: `Tekan E untuk membuka Whiteboard`).
2. Pengguna menekan `E` (atau klik objek) untuk membuka modal kolaborasi tanpa meninggalkan ruangan.

---

## 5. Functional Requirements (FR)

### FR-1: Authentication, User Profile & Avatar
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-1.1` | Pengguna dapat mendaftar akun baru (`name`, `email`, `password`) dengan validasi format email & kekuatan password. | Must |
| `FR-1.2` | Pengguna dapat login, logout, dan mempertahankan sesi aman menggunakan Access Token + Refresh Token (JWT). | Must |
| `FR-1.3` | Semua route aplikasi (kecuali `/login` & `/register`), endpoint space, WebSocket room, dan LiveKit token wajib terautentikasi (tidak ada guest mode). | Must |
| `FR-1.4` | Pengguna dapat mengubah nama tampilan dan memilih preset sprite avatar (pilihan karakter 2D 4 arah). | Must |
| `FR-1.5` | Pengguna dapat mengatur status kehadiran (`Available`, `Busy`, `Away` / custom status text). | Should |

### FR-2: Space & Template Map Management
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-2.1` | Pengguna dapat membuat *space* baru dengan memilih dari daftar **template map** yang tersedia. | Must |
| `FR-2.2` | Pembuat space otomatis menjadi `owner` dan dapat membagikan invite link atau kode undangan ke pengguna terdaftar lain. | Must |
| `FR-2.3` | Dashboard menampilkan daftar space milik sendiri dan space yang pernah diikuti beserta jumlah pengguna online saat ini. | Must |
| `FR-2.4` | Owner/Admin space dapat mengubah nama space, mengganti template map, atau menghapus space. | Should |
| `FR-2.5` | Owner/Admin dapat menambahkan **custom map** (upload map Tiled JSON + tileset atau menyusun objek via in-app map editor). | Could (Fase 4) |

### FR-3: 2D World & Real-time Multiplayer
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-3.1` | Merender peta 2D dari data JSON tilemap (layer lantai, dinding, furnitur bawah, furnitur atas/foreground untuk efek kedalaman). | Must |
| `FR-3.2` | Pergerakan avatar 4 arah (`up`, `down`, `left`, `right`) dengan animasi *idle* & *walk* serta *collision detection*. | Must |
| `FR-3.3` | Sinkronisasi real-time posisi, arah hadap, animasi, dan join/leave antar semua pengguna dalam satu space via WebSocket. | Must |
| `FR-3.4` | Interpolasi pergerakan avatar lain di client agar tampak halus meskipun update jaringan dikirim secara periodik. | Must |
| `FR-3.5` | Tampilan label nama & indikator status (mic aktif/mute, status ketersediaan) di atas kepala tiap avatar. | Must |
| `FR-3.6` | Fitur *Minimap* dan *Follow User / Locate User* untuk mencari lokasi rekan di peta yang besar. | Should |

### FR-4: Proximity Audio, Video, Screen Share & Private Zones
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-4.1` | Pre-join modal untuk memilih perangkat kamera/mikrofon dan mengatur kondisi awal (mute/unmute). | Must |
| `FR-4.2` | Proximity audio & video otomatis aktif saat jarak antar avatar masuk dalam radius yang ditentukan. | Must |
| `FR-4.3` | Private Zone: semua avatar di `zone_id` yang sama otomatis saling terhubung dan terisolasi dari avatar di luar zona. | Must |
| `FR-4.4` | Kontrol HUD untuk toggle Mic, Camera, Screen Share, dan Leave Space. | Must |
| `FR-4.5` | Tampilan video grid/spotlight yang bisa diperbesar (*expand*) saat rapat atau saat ada yang melakukan *screen share*. | Must |
| `FR-4.6` | *Selective Track Subscription*: client hanya men-subscribe track audio/video dari pengguna yang sedang terhubung (proximity/zone) demi performa browser. | Must |

### FR-5: Chat & Social Presence
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-5.1` | **Global Chat**: pesan terkirim ke seluruh pengguna yang sedang berada di dalam space yang sama. | Must |
| `FR-5.2` | **Nearby / Zone Chat**: pesan hanya terkirim ke pengguna yang saat ini berada dalam radius proximity atau private zone yang sama. | Should |
| `FR-5.3` | Daftar *Online Participants* di sidebar (menampilkan nama, status, dan apakah sedang di zona tertentu). | Must |
| `FR-5.4` | Quick Emotes / Reactions (misal: angkat tangan, tepuk tangan, jempol) yang muncul sementara di atas avatar. | Could |

### FR-6: Interactive Objects
| ID | Kebutuhan | Prioritas |
| :--- | :--- | :---: |
| `FR-6.1` | Objek bertipe **Embed / Link** (buka dokumen, video, atau halaman web di modal saat menekan `E`). | Should |
| `FR-6.2` | Objek bertipe **Collaborative Whiteboard** (integrasi papan tulis interaktif seperti Excalidraw per objek/ruangan). | Should |
| `FR-6.3` | Objek bertipe **Portal / Spawn** untuk berpindah area/lantai di dalam space. | Could |

---

## 6. Non-Functional Requirements (NFR)

| Kategori | Target / Standar |
| :--- | :--- |
| **Latency Real-time** | Pembaruan posisi avatar < 100 ms pada jaringan normal; server broadcast tick 15–20 Hz. |
| **Performa Client** | Rendering canvas 2D stabil di 60 FPS pada laptop standar; konsumsi CPU/bandwidth tetap rendah melalui *selective video subscription* (maksimal 6–9 video aktif per cluster proximity, atau disesuaikan saat di meeting room). |
| **Skalabilitas** | Target awal 1 instance backend mampu menangani minimal 30–50 pengguna aktif per space dan beberapa ratus koneksi WebSocket konkuren tanpa degradasi. |
| **Keamanan** | Password di-hash dengan `bcrypt`; autentikasi JWT wajib pada seluruh REST API, WebSocket handshake, dan pembuatan token LiveKit; validasi hak akses space di sisi server; ID internal database (`auto-increment`) tidak diekspos ke client (API/FE menggunakan `UUID`). |
| **Maintainability** | Backend (Go) dan Frontend (React/TS) menggunakan arsitektur **Feature-Based (`modules`)** agar setiap domain mudah dikembangkan dan diuji secara terisolasi, dengan seluruh library/runtime menggunakan versi **LTS/Stable terbaru**. |
| **Ketersediaan & Recovery** | Auto-reconnect WebSocket dan LiveKit jika koneksi internet pengguna sempat terputus sebentar. |

---

## 7. Prioritas Rilis (Phased Scope)

| Fase | Fokus Utama | Deliverable Utama |
| :--- | :--- | :--- |
| **Phase 0: Foundation** | Setup repo, container app, auth dasar | Struktur workspace, Docker Compose (FE + BE apps saja; DB terpisah via ENV), Go Gin + GORM, React Vite + shadcn/ui, Sign Up & Login. |
| **Phase 1: 2D World & Multiplayer** | Ruang 2D berjalan & sinkron real-time | CRUD Space dengan Template Map, Phaser 3 tilemap + collision, WebSocket Hub/Room (20 Hz), multi-tab movement sync + interpolasi. |
| **Phase 2: Proximity Media & Zones** | Pengalaman inti ala Gather.town | Integrasi LiveKit, Pre-Join Lobby, Proximity radius audio/video, Private Zones, kontrol Mic/Cam/Screen Share + Spotlight view. |
| **Phase 3: Kolaborasi & Polish** | Fitur kerja tim harian | Global & Nearby Chat, Participant List, Status & Emote, Interactive Objects (Embed & Whiteboard), Avatar Selector. |
| **Phase 4: Custom Map & Scale** | Kustomisasi penuh & kesiapan produksi | Upload Custom Tiled Map + Tileset & gambar ke **Local Storage** (abstraksi siap migrasi ke Object Storage), In-App Object/Map Editor sederhana, Redis pub/sub (opsional untuk multi-instance). |

---

## 8. Success Metrics (Kriteria Keberhasilan MVP)

1. Pengguna baru dapat mendaftar, login, membuat space dari template map, dan masuk ke dunia 2D dalam waktu **< 60 detik**.
2. Dua atau lebih pengguna terautentikasi di browser berbeda dapat bergerak bersama di peta 2D secara halus tanpa *desync* atau *rubber-banding* berlebihan.
3. Audio & video otomatis tersambung dalam **< 1,5 detik** saat avatar mendekat atau masuk ke *private zone*, dan langsung terputus saat menjauh.
4. Tidak ada akses tidak sah: request tanpa token valid ke REST API, WebSocket room, maupun LiveKit token selalu ditolak (`401 Unauthorized`).
