# SakuBerkas

Aplikasi web utilitas dokumen dengan 3 ruang kerja utama: **Konversi Dokumen**,
**PDF Studio**, dan **Generator Pas Foto**, ditambah halaman Beranda dan 4
halaman legal. Proses ringan berjalan di browser (client-side), sedangkan proses
berat (konversi Office, kompresi PDF, OCR, Protect/Unlock PDF, Repair PDF)
dijalankan backend FastAPI + Redis + ARQ worker.

## Struktur Repositori

```text
backend/    FastAPI, SQLModel (SQLite WAL), ARQ worker, CLI API Key, Dockerfile
frontend/   Next.js (App Router, static export ke frontend/out/)
deploy/     docker-compose.yml, nginx.conf, .env.example
docs/       PRD, design.md, task-instruction.md, DECISIONS.md, prototypes/
```

## Prasyarat

**Lokal (tanpa Docker):**

- Python 3.12 + [`uv`](https://docs.astral.sh/uv/)
- Node.js 20+ dan npm
- Redis 5+ (mis. `redis-server` di port 6379)
- Untuk fitur backend penuh: LibreOffice headless (`soffice`), Ghostscript
  (`gs`), `qpdf`, Tesseract (`ind` + `eng`), dan paket Python `ocrmypdf`
  (sudah termasuk di `uv sync`).

**Docker (deploy):**

- Docker Engine + Docker Compose v2 (`docker compose`).

## Menjalankan Lokal

### 1. Backend (API + worker)

```bash
cd backend
uv sync
cp .env.example .env
```

Sesuaikan `.env` bila perlu. Untuk pengembangan lokal, atur
`SAKUBERKAS_REQUIRE_TURNSTILE=false` agar web publik dapat memanggil API tanpa
token Turnstile. Di Windows, arahkan path biner LibreOffice/Ghostscript:
`SAKUBERKAS_LIBREOFFICE_BIN` dan `SAKUBERKAS_GHOSTSCRIPT_BIN`.

Jalankan Redis, lalu buka dua terminal:

```bash
# Terminal 1 - API
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 - worker ARQ (max 2 job berat + cron cleanup tiap 10 menit)
uv run arq app.worker.WorkerSettings
```

Dokumentasi API interaktif: <http://127.0.0.1:8000/docs> dan health check
`GET http://127.0.0.1:8000/api/v1/health`.

### 2. Frontend

```bash
cd frontend
npm ci
npm run dev
```

Buka <http://localhost:3000>. Default API memakai origin yang sama; bila backend
berada di origin lain, set `NEXT_PUBLIC_API_BASE_URL` (mis.
`http://127.0.0.1:8000`) saat `npm run dev` / `npm run build`.

Build statis untuk produksi:

```bash
npm run build   # hasil di frontend/out/
```

### 3. Alternatif lokal dengan Docker Compose

Tanpa container Cloudflare Tunnel, build frontend lalu jalankan service inti:

```bash
cd frontend && npm ci && npm run build
cd ../deploy && cp .env.example .env
docker compose up -d --build api worker redis frontend
```

Aplikasi tersedia di <http://127.0.0.1:8080>. Hentikan dengan
`docker compose down`.

## Membuat API Key

API Key dipakai untuk akses API (header `X-API-Key: sb_live_...`) dengan rate
limit default 30 permintaan/menit dan kuota 500 proses/bulan per kunci. Nilai
penuh hanya ditampilkan sekali; database hanya menyimpan hash SHA-256.

**Lokal:**

```bash
cd backend
uv run python -m app.cli create-key --name personal
uv run python -m app.cli list-keys
uv run python -m app.cli deactivate-key --prefix sb_live_xxxx   # atau --id / --key
```

**Docker Compose:**

```bash
cd deploy
docker compose exec api python -m app.cli create-key --name personal
docker compose exec api python -m app.cli list-keys
docker compose exec api python -m app.cli deactivate-key --id 1
```

Contoh pemakaian API:

```bash
curl -X POST http://127.0.0.1:8080/api/v1/convert \
  -H "X-API-Key: sb_live_..." \
  -F "file=@dokumen.docx" \
  -F "target=pdf"
```

Untuk Penggunaan API Key dari UI web di perangkat sendiri (opsional), simpan di
browser melalui DevTools console: `localStorage.setItem('sakuberkas_api_key',
'sb_live_...')`. Jangan menaruh API Key di kode frontend publik atau repositori.

## Deploy di Proxmox CT 105 (Opsi A: Home Server + Cloudflare Tunnel)

Target container LXC `sakuberkas` (CT 105) dari Blueprint: 2-3 vCPU, 3-4 GB RAM,
swap 1 GB, disk 20-25 GB, Ubuntu 24.04/Debian 12. Resource limit container di
`deploy/docker-compose.yml` sudah dibatasi (total batas ~2.95 vCPU dan ~2.9 GB
RAM untuk frontend, api, worker, redis, cloudflared).

### 1. Siapkan host CT 105

Install Docker Engine + plugin Compose v2, lalu clone repositori ke CT:

```bash
git clone <url-repositori> /opt/sakuberkas
cd /opt/sakuberkas
```

### 2. Build frontend statis

```bash
cd /opt/sakuberkas/frontend
npm ci
npm run build
```

Pastikan `frontend/out/index.html` dan rute legal (`privasi`, `syarat-ketentuan`,
`kebijakan-penggunaan`, `penghapusan-file`) ada. Build default memakai
same-origin (`NEXT_PUBLIC_API_BASE_URL` kosong) sehingga request `/api/*`
melewati Nginx.

### 3. Siapkan Cloudflare Tunnel

1. Di Cloudflare Zero Trust, buat tunnel baru dan salin **tunnel token**.
2. Tambahkan Public Hostname (mis. `sakuberkas.example.com`) dengan service
   `http://frontend:80` (nama service pada network Docker Compose).
3. Tidak perlu membuka port router; `cloudflared` terhubung keluar ke Cloudflare.

### 4. Konfigurasi `.env` dan jalankan stack

```bash
cd /opt/sakuberkas/deploy
cp .env.example .env
nano .env
```

Isi minimal:

- `CLOUDFLARE_TUNNEL_TOKEN=<token dari Cloudflare>`
- `SAKUBERKAS_CORS_ORIGINS=["https://sakuberkas.example.com"]` (ganti domain)
- `SAKUBERKAS_TURNSTILE_SECRET=<secret>` dan `SAKUBERKAS_REQUIRE_TURNSTILE=true`
  bila Cloudflare Turnstile diaktifkan. Catatan: widget Turnstile belum
  terpasang di frontend MVP, sehingga contoh `.env.example` memakai `false`
  agar web publik tetap berfungsi tanpa API Key. Aktifkan `true` setelah widget
  situs Turnstile dipasang dan `X-Turnstile-Token` dikirim frontend.

Jalankan:

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f api worker
```

Verifikasi:

```bash
curl -I http://127.0.0.1:8080
curl http://127.0.0.1:8080/api/v1/health
docker compose exec worker tesseract --list-langs   # harus memuat ind dan eng
docker compose exec worker sh -c 'soffice --version && gs --version && qpdf --version && ocrmypdf --version'
```

Lalu buka domain Cloudflare Tunnel Anda. Nginx menyajikan `frontend/out/`,
mem-proxy `/api/*` ke container `api:8000`, dan membatasi body request 50 MB
(`client_max_body_size 50m`). Port frontend hanya di-bind ke
`127.0.0.1:8080` di CT; akses publik sepenuhnya lewat tunnel.

Buat API Key di server:

```bash
cd /opt/sakuberkas/deploy
docker compose exec api python -m app.cli create-key --name personal
```

### 5. Operasional

- **Update aplikasi:** `git pull`, build ulang frontend (`npm ci && npm run build`
  bila dependensi berubah), lalu `cd deploy && docker compose up -d --build`.
- **Volume:** `sakuberkas_data` menyimpan SQLite (`/app/data/sakuberkas.db`),
  `sakuberkas_jobs` dipakai bersama api/worker untuk file sementara
  (`/tmp/sakuberkas_jobs`), `redis_data` untuk antrean/rate limit.
  File sementara dihapus otomatis maksimal 30 menit setelah pekerjaan selesai.
- **Backup database:**
  `cd deploy && docker compose cp api:/app/data/sakuberkas.db ./backup-sakuberkas.db`.
- **Keamanan:** jangan commit `deploy/.env`; jaga `CLOUDFLARE_TUNNEL_TOKEN` dan
  `SAKUBERKAS_TURNSTILE_SECRET` tetap rahasia; batasi akses SSH ke CT.

## Pengujian

```bash
# Backend
cd backend
uv run pytest
uv run ruff check app tests

# Frontend
cd frontend
npm run typecheck
npm run lint
npm run build
```

Smoke test E2E live (API + worker + Redis berjalan, API Key tersedia):

```bash
cd backend
$env:E2E_API_KEY="sb_live_..."   # PowerShell
uv run python scripts/e2e_smoke.py
```

## Halaman Legal

Rute `/privasi`, `/syarat-ketentuan`, `/kebijakan-penggunaan`, dan
`/penghapusan-file` tersedia statis dan ditautkan dari footer semua halaman.
Keempatnya masih berstatus **draf untuk ditinjau pemilik layanan** sebelum rilis
publik. Keputusan teknis dan deviasi pengembangan dicatat di
`docs/DECISIONS.md`.
