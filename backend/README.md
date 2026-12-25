# SakuBerkas Backend (Fase 5-6)

FastAPI + SQLModel (SQLite WAL) + Redis + ARQ worker untuk konversi dan kompresi
dokumen yang berat serta operasi PDF Studio (kompres, Protect/Unlock, OCR,
Repair). Web publik dan akses API Key dilindungi terpisah (Turnstile +
rate limit per IP vs `X-API-Key` + rate limit per key + kuota bulanan).

## Prasyarat

- Python 3.12 + [`uv`](https://docs.astral.sh/uv/)
- Redis (≥ 5)
- LibreOffice headless (`soffice`) untuk Office ⇄ PDF
- Ghostscript (`gs`) untuk kompresi PDF
- `qpdf`, Tesseract (`ind` + `eng`), dan OCRmyPDF (wheel `uv sync`) untuk OCR/repair

Di Windows, path biner dapat diarahkan lewat env `SAKUBERKAS_LIBREOFFICE_BIN`
dan `SAKUBERKAS_GHOSTSCRIPT_BIN` (lihat `.env.example`). Image Docker lengkap
(LibreOffice + Ghostscript + qpdf + OCRmyPDF + Tesseract `ind`/`eng`) tersedia
di `backend/Dockerfile`; cara deploy ada di `README.md` root.

## Setup

```powershell
cd backend
uv sync
Copy-Item .env.example .env   # lalu sesuaikan
```

## Menjalankan

```powershell
# API
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000

# Worker ARQ (max_jobs = 2, cron cleanup tiap 10 menit)
uv run arq app.worker.WorkerSettings
```

Dokumentasi interaktif: <http://127.0.0.1:8000/docs> dan `/redoc` (OpenAPI di
`/openapi.json`). Nonaktifkan semuanya lewat `SAKUBERKAS_DOCS_ENABLED=false`
(master switch); `SAKUBERKAS_REDOC_ENABLED=false` hanya menyembunyikan `/redoc`.

Upload divalidasi ekstensi **dan magic bytes** (PDF, gambar, OOXML, OLE) sebelum
masuk antrean. Rate limit tambahan: unggahan `10/menit`, hapus latar
`10/jam`, AI Gemini `5/menit` + `10/jam` per API key/IP. `SAKUBERKAS_ENVIRONMENT=production`
menolak `SAKUBERKAS_CORS_ORIGINS` berisi `*` saat startup.

## API Key

```powershell
uv run python -m app.cli create-key --name personal        # nilai penuh tampil sekali
uv run python -m app.cli list-keys
uv run python -m app.cli deactivate-key --prefix sb_live_xxxx
```

Format kunci: `sb_live_` + 32 byte acak (base64url). Hanya SHA-256 hash yang
disimpan di database; cache Redis 5 menit (`sakuberkas:api-key:{hash}`).

## Endpoint (API-1 s.d. API-10)

| Method | Path | Keterangan |
| --- | --- | --- |
| `POST` | `/api/v1/convert` | multipart `file` + `target` (`pdf`, `docx`, `xlsx`, `jpg`, `png`, `md`). 202 `{jobId, status, queue}` |
| `POST` | `/api/v1/compress` | multipart `file` + `level` (`ringan`, `sedang`, `maksimal`). PDF → Ghostscript; Office → hanya gambar di `*/media/` |
| `POST` | `/api/v1/pdf-tool` | multipart `file` PDF + `operation` (`protect`/`unlock`/`ocr`/`repair`), `password` opsional (wajib untuk protect), `language` OCR default `ind+eng`. 202 `{jobId, status, queue, jobToken?}` |
| `GET` | `/api/v1/jobs/{job_id}` | `queued` / `processing` / `done` / `failed` (polling tidak memakan rate limit) |
| `GET` | `/api/v1/download/{job_id}` | hasil siap unduh (404 untuk key lain, 409 belum selesai, 410 sudah dibersihkan) |
| `GET` | `/api/v1/health` | status + snapshot antrean |

Header: `X-API-Key: sb_live_...` untuk akses API; tanpa header → jalur web publik
(rate limit 15/jam/IP; respons `202` menyertakan `jobToken` yang dikirim balik
sebagai `X-Job-Token` untuk polling/unduh). Bila `SAKUBERKAS_REQUIRE_TURNSTILE=true`,
jalur publik juga wajib `X-Turnstile-Token`. Upload maksimal 50 MB.
Format: `.docx .xlsx .pptx .pdf .jpg .jpeg .png .webp` (`.doc .xls .ppt` best effort).

## Penyimpanan & auto-cleanup

- Layout: `{SAKUBERKAS_JOBS_ROOT}/{job_id}/input/input{ext}` dan `.../output/`.
- Cron ARQ tiap 10 menit menghapus workspace job `done`/`failed` yang
  `finished_at`-nya lebih tua dari 30 menit (`job_ttl_minutes`), plus direktori
  yatim tanpa baris DB yang mtime-nya lebih tua dari TTL. Job `queued`/`processing`
  tidak pernah dihapus.
- Alternatif one-shot: `uv run python -m app.cleanup`.

## Tes

```powershell
uv run pytest
uv run ruff check app tests
```

Tes memakai fakeredis dan SQLite sementara; tes `test_processing.py` memakai
LibreOffice/Ghostscript asli bila tersedia di mesin (di-skip jika tidak ada).

Smoke test E2E (butuh API + worker + Redis berjalan):

```powershell
$env:E2E_API_KEY = "sb_live_..."
uv run python scripts/e2e_smoke.py
```
