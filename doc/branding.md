# Pixo Brand Guidelines & Asset Kit

**Pixo** adalah kantor virtual spasial 2D (*2D Spatial Virtual Office*). Identitas visual Pixo mengusung gaya **Pixel-Geometric Modern**: memadukan bentuk ubin piksel yang tajam dan terstruktur (melambangkan peta 2D dan ruang modular) dengan estetika *dark-mode SaaS* modern.

---

## 1. Makna Logo

Simbol **Pixo Mark** terbentuk dari 3 elemen utama di dalam *rounded app tile*:

- **Grid Piksel Huruf "P" (Indigo `#6366F1` → `#818CF8`)**: Menggambarkan huruf awal **Pixo** sekaligus ubin-ubin (*tiles*) pembentuk lantai kantor 2D.
- **Ubin Sudut Cyan (`#22D3EE`) & Piksel Terpisah**: Melambangkan konektivitas spasial, interaksi langsung, dan fleksibilitas peta kustom.
- **Titik Kehadiran Emerald (`#34D399`) di Dalam Ruang "P"**: Merepresentasikan avatar tim yang aktif *online* dan saling terhubung dalam jangkauan *proximity audio/video*.

---

## 2. Palet Warna Brand

| Token | Nama | Hex | Penggunaan |
| :--- | :--- | :--- | :--- |
| `--brand-indigo` | **Primary Indigo** | `#6366F1` | Aksi utama, tombol primary, fokus ring, inti logo |
| `--brand-indigo-light` | **Indigo Glow** | `#818CF8` | Highlight gradient, tautan, aksen ikon di dark UI |
| `--brand-indigo-deep` | **Indigo Deep** | `#4F46E5` | Bayangan gradient, active state |
| `--brand-cyan` | **Spatial Cyan** | `#22D3EE` | Beacon piksel, titik huruf `i`, aksen interaktif & whiteboard |
| `--brand-emerald` | **Presence Emerald** | `#34D399` | Status online, indikator proximity, prompt interaksi |
| `--surface-canvas` | **Warm Obsidian** | `#0A0B10` | Background utama aplikasi & theme-color browser |
| `--surface-card` | **Obsidian Surface** | `#12131B` | Permukaan kartu, modal, dan sidebar |
| `--surface-elevated` | **Elevated Charcoal** | `#1A1C27` | Floating HUD, popover, dan tooltip |
| `--surface-border` | **Hairline Glass** | `rgba(255,255,255,0.08)` | Garis pemisah dan border komponen |
| `--brand-destructive` | **Refined Rose** | `#E11D48` | Aksi keluar / hapus (dan soft rose untuk muted media) |
| `--text-primary` | **Crisp White** | `#F8FAFC` | Teks judul dan wordmark di latar gelap |
| `--text-muted` | **Muted Slate** | `#94A3B8` | Deskripsi, subtitle, dan metadata |

---

## 3. Tipografi

- **Wordmark**: Vektor geometris kustom (`Pixo`) dengan titik huruf `i` berbentuk piksel bersudut bulat agar menyatu dengan ikon mark.
- **UI & Headings**: `Inter`, `system-ui`, `-apple-system`, `sans-serif`.
- **Kode / Invite Code / Shortcut**: `JetBrains Mono` / `ui-monospace`.

---

## 4. Aturan Penggunaan Logo

- **Clear Space**: Sisakan ruang kosong minimal sebesar **1 ukuran ubin piksel** (sekitar `25%` dari tinggi logo) di sekeliling mark atau lockup.
- **Ukuran Minimum**:
  - Icon Mark: minimum `16×16px` (gunakan `favicon.svg` / `favicon.ico` untuk ukuran ≤ 32px).
  - Horizontal Lockup: minimum lebar `100px`.
- **Variasi Latar**:
  - Latar gelap (`#020617`–`#1E293B`): gunakan `logo-horizontal-dark.svg` atau `logo-mono-white.svg`.
  - Latar terang (`#FFFFFF`–`#F1F5F9`): gunakan `logo-horizontal-light.svg` atau `logo-mono-dark.svg`.
- **Hindari**: Meregangkan rasio aspek, mengubah warna titik emerald/cyan di luar palet resmi, atau menaruh versi teks gelap di atas latar gelap.

---

## 5. Inventaris Aset

### Master Source (`assets/brand/`)
| File | Kegunaan |
| :--- | :--- |
| `logo-mark.svg` | Ikon aplikasi utama (vector) |
| `logo-mark-transparent.svg` | Glif "P" piksel tanpa kotak kontainer (untuk overlay/watermark) |
| `logo-mark-512.png`, `logo-mark-1024.png` | Ekspor PNG resolusi tinggi untuk store, profil sosial media, deck |
| `logo-horizontal-dark.svg` / `.png` | Lockup horizontal (teks terang) untuk latar gelap |
| `logo-horizontal-light.svg` / `.png` | Lockup horizontal (teks gelap) untuk latar terang |
| `logo-mono-white.svg` | Lockup monokrom putih |
| `logo-mono-dark.svg` | Lockup monokrom gelap |
| `favicon.svg` | Vektor favicon dengan bobot piksel lebih tebal agar tajam di 16px |
| `og-image.svg` / `og-image.png` | Kartu pratinjau Open Graph & Twitter (`1200×630`) |

### Web & App Runtime (`frontend/public/`)
- `favicon.svg` & `favicon.ico` (multi-res 16/32/48px)
- `apple-touch-icon.png` (`180×180`)
- `icon-192.png` & `icon-512.png` (PWA icons)
- `site.webmanifest` (PWA Web App Manifest)
- `og-image.png` (`1200×630` social share card)
- `brand/` (salinan publik SVG & PNG untuk akses langsung / press kit)

### Komponen React (`frontend/src/components/brand/PixoLogo.tsx`)
Gunakan `<PixoLogo />` di seluruh antarmuka aplikasi:
```tsx
import { PixoLogo } from '@/components/brand/PixoLogo'

// Ikon saja (Auth, Splash, HUD)
<PixoLogo variant="mark" size="lg" />

// Lockup horizontal + tagline (Dashboard Header)
<PixoLogo variant="horizontal" size="md" showTagline />

// Animasi pulse kehadiran (Loading / Splash Screen)
<PixoLogo variant="mark" size="lg" animated />
```
