"""OpenAPI metadata for FastAPI docs (/docs)."""

OPENAPI_TAGS = [
    {"name": "jobs", "description": "Konversi, kompresi, dan operasi PDF lewat antrean ARQ."},
    {"name": "meta", "description": "Informasi layanan."},
]

API_DESCRIPTION = """
Backend API SakuBerkas untuk konversi dan kompresi dokumen berat.

**Akses**
- Web publik: header `X-Turnstile-Token` hasil Cloudflare Turnstile (rate limit
  15/jam/IP). Respons `202` menyertakan `jobToken`; kirim sebagai `X-Job-Token`
  saat polling/unduh.
- API Key pribadi: header `X-API-Key: sb_live_...` (rate limit 30/menit, kuota
  500/bulan). Polling/unduh pakai kunci yang sama.

**Batas**
- Ukuran file maksimal 50 MB.
- Antrean job diproses maksimal 2 job paralel (ARQ + Redis).
- Folder kerja `/tmp/sakuberkas_jobs/{job_id}/` dihapus otomatis >30 menit
  setelah job selesai.

**Alur**
1. `POST /api/v1/convert`, `POST /api/v1/compress`, atau
   `POST /api/v1/pdf-tool` -> `202` + `jobId` (+ `jobToken` untuk jalur publik).
2. `GET /api/v1/jobs/{id}` -> polling status
   `queued` -> `processing` -> `done`/`failed`.
   Jalur publik kirim `X-Job-Token`; jalur API Key kirim `X-API-Key`.
3. `GET /api/v1/download/{id}` -> unduh file hasil (kredensial sama dengan
   polling).

**Optimasi & Keamanan PDF (`POST /api/v1/pdf-tool`)**
- `operation=protect` + `password` (pikepdf, AES-256)
- `operation=unlock` + `password`
- `operation=ocr` + `language` (OCRmyPDF + Tesseract, default `ind+eng`)
- `operation=repair` (qpdf/pikepdf, rekonstruksi XREF)
"""
