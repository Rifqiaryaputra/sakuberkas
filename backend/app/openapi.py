"""OpenAPI metadata for FastAPI docs (/docs)."""

OPENAPI_TAGS = [
    {"name": "jobs", "description": "Konversi dan kompresi dokumen lewat antrean ARQ."},
    {"name": "meta", "description": "Informasi layanan."},
]

API_DESCRIPTION = """
Backend API SakuBerkas untuk konversi dan kompresi dokumen berat.

**Akses**
- API Key pribadi: header `X-API-Key: sb_live_...` (rate limit 30/menit, kuota 500/bulan).
- Web publik: header `X-Turnstile-Token` hasil Cloudflare Turnstile (rate limit 15/jam/IP).

**Batas**
- Ukuran file maksimal 50 MB.
- Antrean job diproses maksimal 2 job paralel (ARQ + Redis).
- Folder kerja `/tmp/sakuberkas_jobs/{job_id}/` dihapus otomatis >30 menit setelah job selesai.

**Alur**
1. `POST /api/v1/convert` atau `POST /api/v1/compress` → `202` + `jobId`.
2. `GET /api/v1/jobs/{id}` → polling status `queued` → `processing` → `done`/`failed`.
3. `GET /api/v1/download/{id}` → unduh file hasil.
"""
