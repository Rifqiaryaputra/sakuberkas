# Task Instruction — SakuBerkas

Dokumen ini adalah instruksi kerja untuk AI coding agent (atau developer) yang membangun **SakuBerkas**. Acuan utama: PRD SakuBerkas v0.2, `design.md` (Design System), dan *Blueprint Development & Deployment*. Jika ada konflik, urutan prioritas: PRD → design.md → Blueprint.

## 0. Aturan Umum

- Bahasa antarmuka: **Bahasa Indonesia**. Kode, nama variabel, dan komentar: Bahasa Inggris.
- Jangan mengarang fitur di luar PRD. Hal yang belum diputuskan ada di PRD Bab 14.2 (masih terbuka); jika terhalang, pilih default yang wajar, tulis di `docs/DECISIONS.md`, lalu lanjut.
- Kerjakan per fase di bawah, berurutan. Setiap fase harus bisa dijalankan dan diuji sebelum lanjut.
- Commit kecil dan sering, pesan commit berformat `feat:`, `fix:`, `chore:`, `docs:`.
- Jangan pernah menaruh API Key, secret, atau `.env` di repositori atau kode frontend.
- Keputusan terbaru (21 Desember 2026) ada di PRD Bab 14.1. Bila ada konflik dengan bagian lain, Bab 14.1 yang dipakai.
- Prioritaskan kebutuhan berprioritas Wajib sebelum Penting. Lebih baik sedikit fitur yang stabil, cepat, dan aman daripada banyak fitur yang sering gagal.

## 0.1 Sumber Prototipe HTML (wajib dibaca sebelum Fase 1)

Folder kerja proyek berisi dokumen di `Agens/` dan prototipe di `html/`:

```
ToolMHS/
├─ Agens/   design.md · PRD.md · task-instruction.md
└─ html/    beranda_localkit.html
            konversi_dokumen_soft_indigo_style.html
            pdf_studio_all_in_one_workspace.html
            generator_pas_foto_soft_indigo_style.html
```

Empat file HTML ini adalah **referensi visual dan perilaku** (layout, token warna, state, interaksi), bukan kode produksi. Aturannya:

- Baca keempat file sebelum membuat komponen. Tiru tampilan dan perilakunya, lalu tulis ulang sebagai komponen React/Next.js (`.tsx`) di `frontend/`. Jangan menyalin HTML mentah, jangan memakai `dangerouslySetInnerHTML`, dan jangan memuat prototipe lewat iframe.
- Pindahkan ke komponen bersama: Navbar, Footer, Toast, ThemeToggle, Dropzone, dan token Tailwind `mirai-*`. Prototipe mengulang bagian ini di tiap file; di Next.js cukup satu kali (`app/layout.tsx`).
- Pemetaan: `beranda_localkit.html` → `/`, `konversi_dokumen_soft_indigo_style.html` → `/konversi-dokumen`, `pdf_studio_all_in_one_workspace.html` → `/pdf-studio`, `generator_pas_foto_soft_indigo_style.html` → `/pas-foto`.
- Ganti semua teks "LocalKit" yang masih ada di prototipe menjadi "SakuBerkas". Nama file prototipe tidak perlu diubah.
- Logika yang di prototipe masih simulasi (progress palsu, tombol sampel, hasil dummy) harus diganti pemrosesan sungguhan sesuai fase masing-masing. Bila prototipe bertentangan dengan PRD, PRD yang dipakai.
- Salin folder `html/` ke `docs/prototypes/` di repositori sebagai arsip referensi; jangan ikut di-build atau dideploy.
- Bila ada kolom yang tidak jelas di prototipe (misalnya ikon, spasi, atau ukuran), ikuti `design.md`.

## 1. Struktur Repositori

```
sakuberkas/
├─ frontend/            # Next.js + TypeScript + Tailwind
├─ backend/             # FastAPI + ARQ worker
├─ deploy/              # docker-compose.yml, nginx.conf, .env.example
├─ docs/                # PRD, design.md, DECISIONS.md, prototypes/ (salinan html/)
└─ README.md
```

### Pemetaan ke Timeline MVP 4 Minggu

| Minggu | Target | Fase |
| --- | --- | --- |
| 1 | Setup Proxmox, Docker, FastAPI, Redis, dan database | Fase 4 (bagian setup) dan kerangka Docker Compose di Fase 6 |
| 2 | API konversi, kompresi, antrean pekerjaan, dan auto-cleanup | Fase 4 |
| 3 | Integrasi frontend, PDF Studio, dan generator pas foto | Fase 1, 2, 3, dan 5 |
| 4 | Testing, keamanan, dokumentasi, dan deployment | Fase 6 |

Fase 1–3 tidak bergantung pada backend, jadi urutan pengerjaan boleh disesuaikan dengan tabel ini (backend lebih dulu). Minggu 3 paling padat; bila terlambat, geser item berprioritas Penting dan jangan menambah fitur baru.

## 2. Fase 1 — Frontend Shell (Beranda + Design System)

**Tujuan:** kerangka aplikasi dan semua token desain siap dipakai.

1. Inisialisasi `frontend/` dengan Next.js (App Router) + TypeScript + Tailwind CSS. Rute: `/`, `/konversi-dokumen`, `/pdf-studio`, `/pas-foto`. Utamakan `output: 'export'` bila tidak ada fitur yang butuh server, dan catat keputusannya di `docs/DECISIONS.md`.
2. Konfigurasi `tailwind.config.js` sesuai design.md:
   - `darkMode: 'class'`
   - warna `mirai-50` #eef2ff, `mirai-100` #e0e7ff, `mirai-200` #c7d2fe, `mirai-500` #5b6bf0, `mirai-600` #4a5ae0, `mirai-700` #3f4cc8
   - `canvas-light` #f7f8fc, `canvas-dark` #0e1117, `surface-dark` #161a23
   - font Inter (400, 500, 600, 700, 800)
3. Buat komponen bersama di `src/components/ui/`: `Button` (primary, dark-contrast, subtle, outline, destructive), `Input`/`Select`, `FilenameInput` (ekstensi terkunci), `Toggle`, `RadioCard`, `Dropzone`, `Toast`, `Modal`, `Badge`.
4. Buat satu `<Navbar />` global (sticky, `h-16`): brand SakuBerkas, 3 tautan, tombol tema, hamburger di mobile, indikator active route `bg-mirai-50 text-mirai-600`.
5. Implementasi tema terang/gelap, disimpan di `localStorage` key `konversi_theme` (`'dark' | 'light'`).
6. Bangun halaman **Beranda**: hero, grid 3 kartu workspace, kartu highlight keunggulan, footer.
7. Semua ikon memakai `lucide-react`.
8. Komponen yang memakai `localStorage`, `pdf-lib`, `pdfjs-dist`, `jspdf`, atau `@huggingface/transformers` ditandai `'use client'`; library berat dimuat dengan dynamic import (`ssr: false`) dan tidak dijalankan saat render di server. Terapkan class `dark` sebelum hydrate agar tidak flicker.
9. Footer memuat tautan ke halaman legal (dibuat di Fase 6).

**Kriteria selesai:** navigasi antar 3 rute placeholder berjalan, tema tersimpan antar halaman, tampilan benar di lebar 375 px dan 1280 px.

## 3. Fase 2 — Generator Pas Foto (100% client-side)

**Tujuan:** PRD modul FOTO-1 s.d. FOTO-7.

1. Stepper 2 tahap: `1. Foto & Background` → `2. Ukuran & Layout A4`; layout `lg:grid-cols-12` (6/6).
2. Dropzone unggah foto; pratinjau pas foto satuan HD (`max-w-[260px]`).
3. Pilihan background: Asli, Merah `#db1514`, Biru `#0054a6`, Putih `#ffffff`, Custom (color picker).
4. Pemisahan background di browser memakai MODNet via `@huggingface/transformers` (MediaPipe sebagai alternatif), jalankan di Web Worker agar UI tidak membeku; tampilkan indikator loading.
5. Ukuran: 2×3, 3×4 (Populer), 4×6, Mix (input kuantitas per ukuran + peringatan bila kapasitas A4 penuh).
6. Mode warna cetak: Full Color, Hitam Putih, ½ Warna ½ BW.
7. Kanvas A4 300 DPI (`#preview-canvas`); ekspor PDF A4 dengan `jspdf` dan JPG satuan.

**Kriteria selesai:** dari foto mentah hingga PDF A4 siap cetak tanpa ada request jaringan ke server SakuBerkas (hanya unduh model AI).

## 4. Fase 3 — PDF Studio (client-side)

**Tujuan:** PRD modul PDFP, PDFE, PDFI-1.

1. Layout satu kartu `max-w-6xl`, info bar file (nama, jumlah halaman, ukuran, badge Terkunci), 4 tab horizontal (`overflow-x-auto no-scrollbar`).
2. Render thumbnail dengan `pdfjs-dist`; manipulasi dokumen dengan `pdf-lib`.
3. Tab **Atur Halaman**: pilih semua, putar 90°, landscape, hapus (modal konfirmasi), urut dengan drag-and-drop + tombol `←`/`→` di mobile, gabung/sisip PDF (modal; posisi akhir/awal/setelah halaman terpilih), ekstrak halaman terpilih, split berdasarkan rentang (`1-3, 5`).
4. Tab **Edit & Watermark**: watermark teks, nomor halaman (grid posisi 3×3, margin, angka awal, rentang, format), modal Crop (margin % atas/bawah/kiri/kanan), modal Sign (canvas 3 warna tinta, mode ketik, drag mouse dan sentuh, slider ukuran, halaman target; gunakan `touch-none`).
5. Semua pengaturan tampil **langsung** di thumbnail (live overlay).
6. Bar ekspor persisten: input nama file `.pdf` + tombol **Proses & Unduh PDF**.
7. Tab **PDF Intelligence**: PDF → Markdown (aktif, client-side); AI Summarizer dan Translate PDF tampil nonaktif dengan badge Coming Soon.
8. Tab **Optimasi & Keamanan**: bangun UI-nya sekarang, sambungkan ke backend di Fase 5.

**Kriteria selesai:** semua fitur client-side berjalan di Chrome desktop dan Chrome Android; tanda tangan bisa digambar dan digeser dengan sentuhan tanpa halaman ikut scroll.

## 5. Fase 4 — Backend MVP

**Tujuan:** PRD modul API-1 s.d. API-9.

1. `backend/` memakai Python 3.12, FastAPI, SQLModel (SQLite mode WAL), Redis, ARQ.
2. Endpoint:
   - `POST /api/v1/convert` — Office ↔ PDF (LibreOffice headless; pdf2docx; pdfplumber + openpyxl)
   - `POST /api/v1/compress` — PDF via Ghostscript; Office via zipfile + Pillow (hanya gambar di `*/media/`, teks dan rumus tidak disentuh)
   - `GET /api/v1/jobs/{id}` — status: `queued`, `processing`, `done`, `failed`
   - `GET /api/v1/download/{id}`
3. Worker ARQ dengan `max_jobs = 2`.
4. File kerja di `/tmp/sakuberkas_jobs/{job_id}/`; cron ARQ tiap 10 menit menghapus folder yang sudah lebih dari 30 menit setelah job selesai. Job yang masih berjalan tidak boleh terhapus; dasar hitung dicatat di `docs/DECISIONS.md` (PRD Bab 14.2).
5. Batas ukuran upload 50 MB per file (nilai awal, dari env) dan validasi tipe file. Format diterima: DOCX, XLSX, PPTX, PDF, JPG, JPEG, PNG, WebP; DOC, XLS, PPT sebagai best effort lewat LibreOffice.
6. Tabel SQLite: `api_keys`, `jobs`, `usage_logs` (lihat PRD Bab 9).
7. Middleware autentikasi `X-API-Key`: cocokkan hash SHA-256, cache 5 menit di Redis, rate limit sliding window per kunci (nilai awal 30 request/menit) dan kuota bulanan (nilai awal 500 proses/bulan/key). Key berformat `sb_live_` + 32 byte acak, ditampilkan penuh sekali saat dibuat. Sediakan script CLI `python -m app.cli create-key` dan `deactivate-key`. API Key hanya untuk penggunaan pribadi dan integrasi internal; jangan membangun fitur penjualan.
8. Akses web publik tanpa API Key: verifikasi Cloudflare Turnstile, rate limit per IP (nilai awal 15 proses/jam, dari env), dan validasi request. CORS ketat (domain dari env) hanya lapisan tambahan, bukan pengamanan utama.
9. Tulis tes otomatis (pytest) untuk auth, rate limit, antrean, dan auto-cleanup.
10. Log aplikasi hanya menyimpan metadata teknis (id job, tipe, status, waktu, id API Key atau IP). Jangan pernah mencatat isi dokumen. Aktifkan dokumentasi interaktif FastAPI di `/docs`.

**Kriteria selesai:** upload `.docx`, polling job, unduh `.pdf` berhasil; job ke-3 saat 2 job berjalan masuk antrean; folder kerja lama terhapus otomatis.

## 6. Fase 5 — Halaman Konversi Dokumen + Integrasi Backend

**Tujuan:** PRD modul KONV-1 s.d. KONV-11 dan PDFS-1 s.d. PDFS-4.

1. Halaman dual-pane `max-w-5xl`: dropdown DARI (termasuk Deteksi Otomatis), tombol Swap, dropdown KE; blokir konversi bila DARI = KE dengan peringatan.
2. Panel kiri: dropzone (+ tombol "Coba pakai file sampel"), kartu file, tombol **Konversi Sekarang**.
3. Panel kanan 3 state: `idle`, `loading` (spinner, progress bar, keterangan engine Browser/VPS API), `done` (ringkasan, badge Client-side/VPS API, Rename File Hasil, toggle Kompres Ukuran 3 level, tombol **Unduh Hasil Konversi**).
4. Konversi ringan (JPG/JPEG/PNG/WebP → PDF, PDF → JPG/PNG, PDF → Markdown) di browser; konversi Office dan kompresi berat via backend dengan polling `GET /api/v1/jobs/{id}`.
5. Sambungkan tab **Optimasi & Keamanan** PDF Studio: kompres PDF, Protect/Unlock (pikepdf, AES-256), OCR (ocrmypdf, bahasa `ind+eng`), Repair (qpdf/pikepdf). Tambahkan endpoint backend yang dibutuhkan dan catat di `docs/DECISIONS.md`.
6. Buat API client terpusat di `src/lib/api.ts` (base URL dari `NEXT_PUBLIC_API_BASE_URL`); tangani error, timeout, dan status antrean dengan toast yang jelas.

**Kriteria selesai:** seluruh alur PRD Bab 7 (7.1–7.5) dapat dijalankan dari UI.

## 7. Fase 6 — Halaman Legal, Pengujian & Deployment

1. `deploy/docker-compose.yml` dengan service: `frontend` (Nginx menyajikan hasil build Next.js; bila memakai server Node, jalankan sebagai container terpisah di belakang Nginx), `api`, `worker` (LibreOffice, Ghostscript, OCRmyPDF, tesseract ind+eng), `redis`, `cloudflared`.
2. Batasi resource container sesuai Blueprint (target CT 105: 2–3 vCPU, 3–4 GB RAM).
3. `deploy/.env.example` berisi semua variabel (CORS origin, Turnstile secret, batas upload, rate limit, token tunnel) tanpa nilai rahasia.
4. Nginx: sajikan hasil build frontend (`out/` bila static export), proxy `/api/*` ke `api`, `client_max_body_size 50m`.
5. Tulis `README.md`: cara menjalankan lokal, cara deploy, cara membuat API Key.
6. Halaman legal statis berbahasa Indonesia: `/privasi` (Kebijakan Privasi), `/syarat-ketentuan` (Syarat dan Ketentuan), `/kebijakan-penggunaan` (Kebijakan Penggunaan Layanan), `/penghapusan-file` (Informasi Pengelolaan dan Penghapusan File). Isi mengikuti PRD LEGL-1 s.d. LEGL-6: file disimpan sementara, dihapus maksimal 30 menit setelah pekerjaan selesai, tidak dipakai untuk pelatihan AI, isi dokumen tidak dicatat di log. Tulis sebagai draf dan tandai agar ditinjau pemilik sebelum rilis publik. Tautkan dari footer.
7. Uji beban dan keamanan sebelum rilis publik. Target untuk dokumen normal: konversi dan kompresi 10 MB maksimal 60 detik, OCR maksimal 120 detik, 5 pengguna mengirim request bersamaan, maksimal 2 job berjalan dan sisanya antre. Ini target pengujian, bukan jaminan. Uji juga rate limit, Turnstile, batas 50 MB, dan auto-cleanup.

**Kriteria selesai:** `docker compose up -d` di container bersih menjalankan seluruh stack; aplikasi dapat diakses lewat Cloudflare Tunnel; halaman legal dapat dibuka dari footer.

## 8. Definition of Done (berlaku untuk tiap fase)

- [ ] Tampilan sesuai design.md (token warna, radius, tipografi) di mode terang dan gelap.
- [ ] Berfungsi di layar 375 px; target sentuh minimal 40 px (aksi utama 44 px).
- [ ] Tidak ada error di console; tipe TypeScript lolos (`tsc --noEmit`) dan lint bersih.
- [ ] Fitur client-side tidak mengirim file pengguna ke server.
- [ ] Persyaratan di PRD untuk fase tersebut terpenuhi; perbedaan dicatat di `docs/DECISIONS.md`.

## 9. Di Luar Lingkup (jangan dikerjakan)

- AI Summarizer dan Translate PDF (hanya tampilan nonaktif).
- Akun pengguna, langganan, dan PostgreSQL.
- Arsitektur hybrid VPS + Tailscale/WireGuard.
- Penjualan atau monetisasi API Key.
- Blog, artikel, dan landing page SEO per kategori (cukup siapkan struktur Next.js).
- Ekstraksi informasi dokumen dan tanya jawab PDF.
- Format gambar HEIC, TIFF, dan SVG.
