# PRODUCT REQUIREMENTS DOCUMENT (PRD)

# SakuBerkas

**STATUS: DRAFT SEMENTARA**

| | |
| --- | --- |
| **Nama Produk** | SakuBerkas |
| **Versi Dokumen** | v0.2 (Draft Sementara) |
| **Disusun oleh** | Rifqi Arya Putra (Pengembang) |
| **Untuk** | SakuBerkas (nama kerja sementara) |
| **Tanggal** | 21 Desember 2026 |
| **Dokumen Terkait** | Design System & UI/UX Specification SakuBerkas (`design.md`); Blueprint Development & Deployment SakuBerkas; Keputusan TBD (21 Desember 2026) |

---

## 1. Ringkasan Produk (Overview)

Pengolahan dokumen dan foto sehari-hari, seperti konversi Word/Excel/PowerPoint ke PDF, menggabung atau membagi PDF, menandatangani PDF, dan membuat pas foto, umumnya tersebar di banyak situs terpisah. Banyak situs tersebut mewajibkan unggah file ke server pihak ketiga, menampilkan iklan, membatasi jumlah proses, atau memecah pengguna ke puluhan halaman berbeda untuk setiap fungsi kecil.

SakuBerkas adalah aplikasi web utilitas yang menyatukan fungsi-fungsi tersebut ke dalam 3 ruang kerja utama: **Konversi Dokumen**, **PDF Studio**, dan **Generator Pas Foto**, ditambah halaman **Beranda** sebagai pintu masuk. Proses ringan dijalankan langsung di browser pengguna (client-side) sehingga file tidak meninggalkan perangkat, sedangkan proses berat (konversi Office, kompresi berat, OCR, proteksi PDF) dijalankan oleh backend API di home server Proxmox milik pengembang. Tujuannya adalah menyediakan alat kerja yang cepat, ringkas, privat, dan nyaman dipakai di HP maupun desktop.

## 2. Tujuan & Sasaran (Goals)

- Menyatukan belasan fungsi PDF, dokumen, dan foto ke dalam 3 ruang kerja utama sehingga pengguna tidak berpindah ke puluhan halaman terpisah.
- Menjaga privasi pengguna dengan memproses sebanyak mungkin pekerjaan di browser, sehingga file tidak diunggah ke server untuk proses ringan.
- Memberi umpan balik visual langsung (live preview) pada setiap pengaturan, seperti watermark, nomor halaman, crop, rotasi, dan layout A4.
- Menjaga beban home server (CPU 2 core / 4 thread) tetap stabil melalui antrean tugas dan pembatasan proses paralel untuk pekerjaan berat.
- Menyediakan pengalaman yang nyaman di HP maupun desktop, termasuk interaksi sentuh untuk tanda tangan digital dan penataan halaman.
- Menyediakan akses API ber-API Key untuk aplikasi lain atau pengguna tertentu, terpisah dari akses web publik.

## 3. Pengguna & Peran (Users & Roles)

- **Pengguna Web Publik (tanpa login):** Mengakses 3 ruang kerja lewat browser di HP atau desktop untuk mengonversi dokumen, mengolah PDF, dan membuat pas foto. Dibatasi oleh rate limit per IP dan proteksi Cloudflare Turnstile.
- **Pengguna API (pemegang API Key):** Script pribadi atau integrasi internal yang memanggil endpoint backend dengan header `X-API-Key`, dengan kuota dan rate limit sesuai kunci masing-masing. Pada MVP API Key belum dijual.
- **Pengelola Sistem (pengembang):** Membuat dan menonaktifkan API Key, memantau penggunaan serta sumber daya server, dan menjaga container tetap sehat.

## 4. Ruang Lingkup (Scope)

### 4.1 Termasuk (MVP)

- Halaman Beranda dengan navbar global, hero, kartu 3 ruang kerja, highlight keunggulan, dan footer yang memuat tautan ke halaman legal.
- Konversi Dokumen: Office ↔ PDF (.docx, .xlsx, .pptx; .doc, .xls, .ppt sebagai best effort), konversi gambar (JPG, JPEG, PNG, WebP) ke PDF, PDF → JPG/PNG, PDF → Markdown, serta kompresi hasil.
- PDF Studio: atur halaman (gabung, sisip, ekstrak, split, hapus, putar, landscape), watermark, nomor halaman, crop, tanda tangan, kompres, Protect/Unlock, OCR, Repair, dan PDF to Markdown.
- Generator Pas Foto: ganti background dengan AI di browser, ukuran 2×3, 3×4, 4×6, dan Mix, layout A4 300 DPI, serta unduhan PDF A4 dan JPG satuan.
- Backend API (FastAPI + Redis + ARQ) untuk konversi dan kompresi berat, antrean tugas, status job, unduhan hasil, API Key, rate limit, dan auto-cleanup file sementara.
- Mode terang/gelap dan tampilan responsif.
- Halaman legal: Kebijakan Privasi, Syarat dan Ketentuan, Kebijakan Penggunaan Layanan, serta informasi pengelolaan dan penghapusan file.

### 4.2 Di Luar Lingkup Awal / Fase Lanjutan

- AI Summarizer PDF dan Translate PDF (ditandai Coming Soon di prototipe).
- Akun pengguna, langganan, dan migrasi database ke PostgreSQL.
- Arsitektur hybrid dengan VPS sebagai gateway.
- Blog dan konten SEO, monetisasi API, ekstraksi informasi dan tanya jawab PDF, serta format gambar tambahan (HEIC, TIFF, SVG).

Rincian ada di Bab 13.

## 5. Asumsi & Batasan (Assumptions & Constraints)

- **Batasan perangkat keras (dari Blueprint):** Home server Proxmox memakai Intel Core i5-7200U (2 core / 4 thread), RAM 15,48 GiB, dan disk root 66,35 GiB. Container yang disarankan: 2–3 vCPU, 3–4 GB RAM, swap 1 GB, disk 20–25 GB.
- **Batasan concurrency (dari Blueprint):** Proses berat (LibreOffice, OCR) dibatasi `max_jobs = 2`; permintaan berikutnya masuk antrean.
- **Batasan ukuran upload (keputusan):** Maksimal 50 MB per file di Nginx/FastAPI; batas upload Cloudflare Free 100 MB per request berfungsi sebagai pengaman tambahan.
- **Penyimpanan sementara (dari Blueprint):** File upload dan hasil disimpan di `/tmp/sakuberkas_jobs/{job_id}/` dan dihapus otomatis jika berumur lebih dari 30 menit; pembersihan berjalan setiap 10 menit.
- **Database tahap awal (dari Blueprint):** SQLite (mode WAL) + Redis; migrasi ke PostgreSQL bila nanti ada akun user atau langganan.
- **Pembagian beban (dari Blueprint):** Proses ringan di browser; proses berat di backend server.
- **Pendekatan desain (dari design.md):** Mobile-first, Soft Indigo Minimalism, dark/light mode, target sentuh minimal 40–44 px.
- **Asumsi pengembang:** Pengguna web publik tidak perlu login pada MVP.
- **Batas penggunaan awal (keputusan):** Web publik 15 proses/jam/IP; API Key 30 request/menit dan kuota 500 proses/bulan/key; maksimal 2 job backend bersamaan; file maksimal 50 MB. Angka ini perlu divalidasi lewat uji beban dan keamanan sebelum peluncuran publik.
- **Asumsi pengembang:** Batas "proses" di atas dihitung untuk proses yang berjalan di backend, bukan proses di browser.
- **Asumsi pengembang:** Kualitas hasil konversi PDF → Word/Excel bergantung pada library pdf2docx dan pdfplumber, sehingga dokumen dengan tata letak kompleks mungkin tidak identik dengan aslinya.
- **Ketergantungan pihak ketiga:** Model AI pemisah background (MODNet via `@huggingface/transformers` atau MediaPipe) berjalan di browser dan perlu diunduh saat pertama dipakai; Cloudflare Tunnel dan Turnstile dipakai untuk akses publik dan proteksi bot.
- **Deployment dan biaya (keputusan):** Opsi A (home server Proxmox + Cloudflare Tunnel) dipilih; tidak ada biaya VPS bulanan (biaya domain tidak termasuk). VPS (Opsi B) baru dipertimbangkan bila kebutuhan uptime, trafik, dan jumlah pengguna meningkat.
- **Frontend (keputusan):** Next.js + TypeScript + Tailwind CSS sejak awal agar siap untuk SEO; backend Python + FastAPI terpisah.
- **Timeline MVP (keputusan):** 4 minggu, dikerjakan sendiri. Minggu 1: setup Proxmox, Docker, FastAPI, Redis, dan database. Minggu 2: API konversi, kompresi, antrean, dan auto-cleanup. Minggu 3: integrasi frontend, PDF Studio, dan generator pas foto. Minggu 4: pengujian, keamanan, dokumentasi, dan deployment. Estimasi ini mengasumsikan waktu pengerjaan cukup tersedia.
- **Nama produk:** SakuBerkas adalah nama kerja (working title) dan belum final.

## 6. Kebutuhan Fungsional (Functional Requirements)

### 6.1 Umum — Beranda & Navigasi

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| NAV-1 | Sistem menampilkan satu komponen Navbar global (sticky, tinggi 64 px) berisi brand SakuBerkas, tautan ke 3 ruang kerja, tombol tema, dan menu hamburger di mobile, identik di semua halaman. | Wajib |
| NAV-2 | Navbar menandai halaman aktif (active route) dengan gaya `bg-mirai-50 text-mirai-600`. | Penting |
| NAV-3 | Beranda menampilkan hero (badge status, headline gradien, deskripsi, tombol Mulai Pilih Alat dan Buka PDF Studio). | Wajib |
| NAV-4 | Beranda menampilkan grid 3 kartu ruang kerja (ikon, badge kategori, deskripsi, feature tags, panah aksi) yang menautkan ke halaman masing-masing. | Wajib |
| NAV-5 | Beranda menampilkan kartu highlight keunggulan (Ringkas, Privasi, Mobile & Desktop) dan footer satu baris yang memuat tautan ke halaman legal. | Penting |
| NAV-6 | Pengguna dapat beralih mode terang/gelap; pilihan disimpan di `localStorage` dengan key `konversi_theme` dan berlaku di seluruh halaman. | Wajib |
| NAV-7 | Sistem menampilkan notifikasi toast (info, sukses, error) yang hilang otomatis dalam 2,4–3,4 detik. | Wajib |

### 6.2 Pengguna — Konversi Dokumen

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| KONV-1 | Pengguna memilih format asal (DARI, termasuk Deteksi Otomatis) dan format tujuan (KE) lewat dropdown, serta dapat menukarnya dengan tombol Swap. | Wajib |
| KONV-2 | Pengguna mengunggah file lewat dropzone (klik atau drag-and-drop) dan melihat kartu file (nama, ekstensi, ukuran) dengan tombol hapus dan ganti file. | Wajib |
| KONV-3 | Dropzone menyediakan tombol Coba pakai file sampel. | Penting |
| KONV-4 | Sistem mencegah konversi bila format DARI sama dengan KE dan menampilkan peringatan. | Wajib |
| KONV-5 | Sistem mengonversi .docx, .xlsx, .pptx ke PDF dan sebaliknya melalui backend (LibreOffice headless, pdf2docx, pdfplumber + openpyxl). | Wajib |
| KONV-6 | Sistem mengonversi gambar (JPG, JPEG, PNG, WebP) ke PDF, PDF ke JPG/PNG, dan PDF ke Markdown langsung di browser. | Wajib |
| KONV-7 | Panel hasil menampilkan tiga state: idle, loading (spinner, progress bar, keterangan engine Browser atau VPS API), dan done. | Wajib |
| KONV-8 | Pada state done, sistem menampilkan ringkasan hasil dengan badge Client-side atau VPS API, serta input Rename File Hasil dengan ekstensi terkunci. | Wajib |
| KONV-9 | Pengguna dapat mengaktifkan Kompres Ukuran dengan 3 level (Ringan, Sedang, Maksimal) dan melihat estimasi ukuran; untuk file Office hanya gambar di folder media/ yang dikompres, teks dan rumus tidak berubah. | Penting |
| KONV-10 | Pengguna mengunduh hasil konversi lewat tombol Unduh Hasil Konversi. | Wajib |
| KONV-11 | Untuk proses di backend, frontend memantau status job lewat polling dan menampilkan antrean bila server sedang penuh. | Wajib |
| KONV-12 | Sistem menerima format Office lama (.doc, .xls, .ppt) sebagai best effort lewat LibreOffice; hasil tidak dijamin identik dengan dokumen asli. | Penting |

### 6.3 Pengguna — PDF Studio: Atur Halaman

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| PDFP-1 | Pengguna mengunggah atau mengganti PDF aktif; info bar menampilkan nama file, jumlah halaman, ukuran, dan badge Terkunci bila diproteksi. | Wajib |
| PDFP-2 | Sistem menampilkan grid thumbnail halaman (2 kolom di mobile, 3 kolom di tablet/desktop) dengan pemilihan halaman dan tombol Pilih semua. | Wajib |
| PDFP-3 | Pengguna mengurutkan halaman dengan drag-and-drop atau tombol geser (←/→) di mobile. | Wajib |
| PDFP-4 | Pengguna memutar halaman terpilih 90° dan mengubah orientasi ke landscape, dengan pratinjau langsung. | Wajib |
| PDFP-5 | Pengguna menghapus halaman terpilih setelah konfirmasi pada modal. | Wajib |
| PDFP-6 | Pengguna menggabung atau menyisipkan satu atau beberapa PDF lain (atau file sampel) di akhir, awal, atau setelah halaman terpilih lewat modal Gabung. | Wajib |
| PDFP-7 | Pengguna mengekstrak halaman terpilih menjadi PDF baru. | Wajib |
| PDFP-8 | Pengguna memecah PDF berdasarkan rentang halaman (contoh `1-3, 5`). | Wajib |
| PDFP-9 | Bar ekspor persisten menyediakan input nama file `.pdf` dan tombol Proses & Unduh PDF. | Wajib |

### 6.4 Pengguna — PDF Studio: Edit & Watermark

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| PDFE-1 | Pengguna mengaktifkan watermark teks dan melihat hasilnya langsung pada thumbnail. | Wajib |
| PDFE-2 | Pengguna mengaktifkan nomor halaman dengan pilihan posisi (grid 3×3), margin, angka awal, rentang halaman, dan format teks, dengan pratinjau langsung. | Wajib |
| PDFE-3 | Pengguna memotong halaman lewat modal Crop dengan input margin atas, bawah, kiri, dan kanan dalam persen serta pratinjau area potong. | Wajib |
| PDFE-4 | Pengguna menambahkan tanda tangan lewat modal Sign: mode Gambar (canvas dengan 3 warna tinta) atau Ketik Teks, slider ukuran, penempatan dengan drag (mouse dan sentuh), dan pemilihan halaman target. | Wajib |

### 6.5 Pengguna — PDF Studio: Optimasi & Keamanan

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| PDFS-1 | Pengguna mengompres PDF dengan 3 level dan melihat estimasi ukuran; proses berat dijalankan di backend (Ghostscript/qpdf). | Wajib |
| PDFS-2 | Pengguna memproteksi PDF dengan password (enkripsi AES-256) dan membuka proteksi (Unlock) lewat backend (pikepdf). | Wajib |
| PDFS-3 | Pengguna menjalankan OCR PDF (OCRmyPDF + Tesseract, bahasa Indonesia dan Inggris) lewat backend. | Penting |
| PDFS-4 | Pengguna memperbaiki PDF rusak (Repair) dengan rekonstruksi XREF lewat backend (qpdf/pikepdf). | Penting |

### 6.6 Pengguna — PDF Studio: PDF Intelligence

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| PDFI-1 | Pengguna mengonversi PDF ke Markdown di browser (badge Client, aktif). | Wajib |
| PDFI-2 | Sistem menampilkan AI Summarizer dan Translate PDF sebagai fitur nonaktif dengan badge Coming Soon. | Penting |
| PDFI-3 | AI Summarizer dan Translate PDF berfungsi penuh. | Fase 2 |

### 6.7 Pengguna — Generator Pas Foto

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| FOTO-1 | Pengguna mengunggah foto lewat dropzone dan melihat pratinjau pas foto satuan resolusi HD. | Wajib |
| FOTO-2 | Pengguna memilih background: Asli, Merah (#db1514), Biru (#0054a6), Putih (#ffffff), atau warna kustom lewat color picker. | Wajib |
| FOTO-3 | Sistem memisahkan latar belakang dengan model AI di browser (MODNet atau MediaPipe) dan menampilkan indikator loading. | Wajib |
| FOTO-4 | Pengguna memilih ukuran 2×3, 3×4 (populer), 4×6, atau Mix/Campur; pada mode Mix pengguna mengisi kuantitas tiap ukuran dan sistem memperingatkan bila kapasitas A4 penuh. | Wajib |
| FOTO-5 | Pengguna memilih mode warna cetak: Full Color, Hitam Putih, atau ½ Warna ½ BW. | Penting |
| FOTO-6 | Sistem menampilkan pratinjau kanvas A4 300 DPI dan pengguna mengunduh PDF A4 (siap print) serta JPG satuan; pada Tahap 1 pengguna dapat mengunduh pas foto satuan HD. | Wajib |
| FOTO-7 | Antarmuka berupa stepper 2 tahap (Foto & Background, lalu Ukuran & Layout A4) dengan tombol kembali dan lanjut. | Wajib |

### 6.8 Sistem — Backend API & Akses

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| API-1 | Sistem menyediakan `POST /api/v1/convert` untuk konversi Office ↔ PDF. | Wajib |
| API-2 | Sistem menyediakan `POST /api/v1/compress` untuk kompresi PDF (Ghostscript) dan file Office (Pillow pada folder media/). | Wajib |
| API-3 | Sistem menyediakan `GET /api/v1/jobs/{id}` untuk status job dan `GET /api/v1/download/{id}` untuk mengunduh hasil. | Wajib |
| API-4 | Sistem memproses job lewat antrean (Redis + ARQ) dengan maksimal 2 job paralel. | Wajib |
| API-5 | Sistem memvalidasi header `X-API-Key` dengan mencocokkan hash SHA-256 di database dan menerapkan rate limit (awal 30 permintaan/menit) serta kuota bulanan (awal 500 proses/bulan) per kunci. | Wajib |
| API-6 | Pengelola membuat API Key berformat `sb_live_...` (ditampilkan penuh hanya sekali) dan dapat menonaktifkannya; pada MVP kunci hanya untuk penggunaan pribadi dan integrasi internal. | Penting |
| API-7 | Akses web publik dilindungi Cloudflare Turnstile, rate limit per IP (awal 15 proses/jam), dan validasi request; CORS ketat hanya sebagai lapisan tambahan. | Wajib |
| API-8 | Sistem menghapus otomatis folder pekerjaan berumur lebih dari 30 menit lewat scheduler setiap 10 menit. | Wajib |
| API-9 | Sistem menolak file yang melebihi batas ukuran upload (50 MB per file). | Wajib |
| API-10 | Sistem menyediakan dokumentasi API interaktif lewat FastAPI `/docs`. | Penting |

### 6.9 Umum — Halaman Legal & Kebijakan Data

| ID | Kebutuhan Fungsional | Prioritas |
| --- | --- | --- |
| LEGL-1 | Sistem menyediakan halaman Kebijakan Privasi. | Wajib |
| LEGL-2 | Sistem menyediakan halaman Syarat dan Ketentuan. | Wajib |
| LEGL-3 | Sistem menyediakan halaman Kebijakan Penggunaan Layanan. | Wajib |
| LEGL-4 | Sistem menyediakan halaman informasi pengelolaan dan penghapusan file: file disimpan sementara selama proses, dan file upload serta hasil dihapus otomatis maksimal 30 menit setelah pekerjaan selesai. | Wajib |
| LEGL-5 | Sistem tidak menggunakan file pengguna untuk pelatihan AI dan tidak menyimpan isi dokumen dalam log aplikasi; log hanya menyimpan metadata teknis untuk monitoring dan keamanan. | Wajib |
| LEGL-6 | Footer menautkan ke seluruh halaman legal dari semua halaman. | Wajib |

## 7. Alur Pengguna Utama (Key User Flows)

### 7.1 Konversi Office ke PDF (diproses di backend)

1. Pengguna membuka halaman Konversi Dokumen dan memilih format DARI (misalnya .docx) dan KE (.pdf).
2. Pengguna mengunggah file lewat dropzone; kartu file muncul.
3. Pengguna menekan Konversi Sekarang; panel hasil berstatus "loading" dengan keterangan engine "VPS API".
4. Frontend mengirim file ke `POST /api/v1/convert` dan memantau `GET /api/v1/jobs/{id}`; bila server penuh, job menunggu di antrean.
5. Setelah selesai, panel hasil berstatus "done": pengguna dapat mengganti nama file hasil dan mengaktifkan Kompres Ukuran.
6. Pengguna menekan Unduh Hasil Konversi; file hasil dihapus otomatis oleh server setelah lebih dari 30 menit.

### 7.2 Konversi dengan format sama (pengecualian)

1. Pengguna memilih format DARI dan KE yang sama.
2. Sistem menampilkan peringatan dan tombol Konversi Sekarang tidak menjalankan proses.
3. Pengguna mengubah salah satu format (atau menekan Swap) lalu melanjutkan.

### 7.3 Mengatur dan mengekspor PDF di PDF Studio

1. Pengguna mengunggah PDF; grid thumbnail halaman muncul.
2. Pengguna memilih halaman, lalu memutar, mengubah ke landscape, mengurutkan dengan drag-and-drop, atau menghapus (dengan konfirmasi modal).
3. Pengguna membuka tab Edit & Watermark, mengaktifkan watermark atau nomor halaman, dan melihat hasil langsung di thumbnail.
4. Pengguna membuka modal Sign, membuat tanda tangan (gambar atau ketik), menyeret ke posisi yang diinginkan, dan memilih halaman target.
5. Pengguna mengisi nama file di bar ekspor dan menekan Proses & Unduh PDF; seluruh proses berjalan di browser.

### 7.4 Proteksi PDF dengan password

1. Pengguna membuka tab Optimasi & Keamanan dan memilih Password PDF mode Protect.
2. Pengguna memasukkan password dan menekan Proses & Unduh PDF.
3. File dikirim ke backend (pikepdf, AES-256); job berstatus antre, diproses, lalu selesai.
4. Pengguna mengunduh PDF terkunci; PDF tersebut menampilkan badge "Terkunci" bila diunggah kembali.

### 7.5 Membuat pas foto cetak A4

1. Pengguna membuka Generator Pas Foto dan mengunggah foto di Tahap 1.
2. Model AI di browser memisahkan latar belakang (indikator loading tampil); pengguna memilih background Merah, Biru, Putih, atau warna kustom.
3. Pengguna menekan lanjut ke Tahap 2 dan memilih ukuran (misalnya 3×4) serta mode warna cetak.
4. Pada mode Mix, pengguna mengisi kuantitas; bila melebihi kapasitas, sistem menampilkan peringatan kapasitas A4 penuh.
5. Pengguna melihat pratinjau kanvas A4 300 DPI dan mengunduh PDF A4 (siap print) atau JPG satuan.

## 8. UI/UX Overview

### 8.1 Gaya & Tema Visual

SakuBerkas memakai gaya **Soft Indigo Minimalism**: antarmuka bersih, terang, dan berorientasi alat kerja (utility-first). Warna aksen utama Indigo `#5b6bf0` (token `mirai-500`) dipakai hemat untuk aksi utama, status aktif, dan sorotan interaktif.

| Aspek | Spesifikasi |
| --- | --- |
| Warna utama | `mirai-500` #5b6bf0 (CTA), `mirai-600` #4a5ae0 (hover), `mirai-50` #eef2ff (latar subtle) |
| Latar halaman | `canvas-light` #f7f8fc (terang), `canvas-dark` #0e1117 (gelap), kartu gelap `surface-dark` #161a23 |
| Warna semantik | Emerald untuk sukses, rose untuk hapus/error, amber untuk peringatan/Coming Soon/Terkunci |
| Tipografi | Inter (400–800), antialiased; H1 hero `text-3xl sm:text-5xl font-extrabold` |
| Radius | Kartu dan modal `rounded-2xl`; tombol, input, sub-kartu `rounded-xl`; badge dan toggle `rounded-full` |
| Elevasi | Kartu sangat halus (bergantung pada border tipis); modal `shadow-2xl` dengan backdrop blur |
| Mode tema | `darkMode: 'class'`, tersimpan di `localStorage` key `konversi_theme`, transisi `duration-200` |

Prinsip UX utama: workspace terpadu (3 ruang kerja), umpan balik visual langsung, dan guardrails (validasi format sama, konfirmasi sebelum hapus halaman, catatan edukasi seperti "Hanya mengompres gambar, tata letak & rumus tetap aman").

### 8.2 Perangkat & Responsivitas

- Mobile-first dan ramah sentuh: tinggi minimal elemen interaktif 40 px (`h-10`) hingga 44 px (`h-11`) untuk aksi utama.
- Layout split (2 kolom, 8/4, 6/6) menumpuk vertikal di bawah breakpoint `md`/`lg` dengan garis pemisah.
- Tab dan bar aksi cepat memakai `overflow-x-auto no-scrollbar`; canvas tanda tangan dan area drag memakai `touch-none`.
- Lebar kontainer maksimum `max-w-6xl` (Beranda, PDF Studio, Pas Foto) dan `max-w-5xl` (Konversi Dokumen).

### 8.3 Referensi Desain

Konsep dual-pane Konversi Dokumen merujuk pada pola Google Translate. Acuan visual lainnya adalah 4 prototipe HTML SakuBerkas sendiri.

### 8.4 Wireframe / Mockup Level Tinggi

| Halaman | Layout ringkas |
| --- | --- |
| Beranda | Navbar sticky, hero, grid 3 kartu workspace, kartu highlight 3 kolom, footer |
| Konversi Dokumen | 1 kartu dual-pane: bar format DARI ⇄ KE, panel kiri (input), panel kanan (idle / loading / done) |
| PDF Studio | Info bar file, 4 tab (Atur Halaman, Edit & Watermark, Optimasi & Keamanan, PDF Intelligence); kiri 8 kolom (toolbar + grid thumbnail), kanan 4 kolom (pengaturan + bar ekspor); 4 modal (hapus, gabung, crop, tanda tangan) |
| Generator Pas Foto | Stepper 2 tahap di kiri; kanan pratinjau adaptif (satuan HD pada Tahap 1, kanvas A4 300 DPI pada Tahap 2) |

Saat migrasi ke Next.js/React, ikon diseragamkan memakai `lucide-react`.

## 9. Model Data & Database Overview (High-Level)

### 9.1 Ringkasan Basis Data

Tahap awal memakai **SQLite (mode WAL)** sebagai basis data relasional satu file, ditambah **Redis** untuk antrean job dan rate limiting. SQLite dipilih karena tidak membutuhkan daemon terpisah sehingga hemat RAM, dan cukup untuk menyimpan API Key, log penggunaan, dan metadata job. Bila nanti ada akun pengguna atau langganan, data dimigrasikan ke PostgreSQL; karena itu akses data direncanakan memakai SQLAlchemy/SQLModel sejak awal (asumsi pengembang, lihat Bab 5).

Relasi utama: satu API Key dapat memiliki banyak job dan banyak catatan penggunaan; akses web publik tanpa API Key tetap menghasilkan job yang dicatat berdasarkan IP. File upload dan hasil proses tidak disimpan di database, melainkan di folder sementara berbasis UUID dan dihapus otomatis.

### 9.2 Detail Entitas

| Entitas | Field Utama | Keterangan |
| --- | --- | --- |
| `api_keys` | `id`, `name`, `key_prefix`, `key_hash`, `rate_limit_per_min`, `monthly_quota`, `is_active`, `created_at`, `last_used_at` | Hanya hash SHA-256 yang disimpan; key penuh ditampilkan satu kali saat dibuat. Format kunci `sb_live_...`. |
| `jobs` | `id` (UUID), `type`, `status`, `api_key_id`, `client_ip`, `input_name`, `created_at`, `finished_at` | Metadata job konversi/kompresi/OCR dan sebagainya. Daftar field adalah asumsi pengembang; `status` meliputi antre, diproses, selesai, gagal. |
| `usage_logs` | `id`, `api_key_id`, `endpoint`, `created_at` | Dasar penghitungan kuota bulanan dan pemantauan penggunaan. Daftar field adalah asumsi pengembang. |
| Cache Redis | cache hash API Key (5 menit), counter rate limit (sliding window), antrean ARQ | Bukan data permanen. |
| Data klien (browser) | `konversi_theme` di `localStorage` | Preferensi tema terang/gelap. |

Catatan: tabel `jobs` dan `usage_logs` disebut dalam Blueprint hanya sebagai kebutuhan ("usage logs dan metadata job"); skema field di atas perlu dikonfirmasi pada tahap desain teknis.

## 10. Kebutuhan Non-Fungsional (Non-Functional Requirements)

- **Performa:** Proses ringan berjalan di browser tanpa beban server; proses berat dibatasi 2 job paralel agar CPU i5-7200U tidak mencapai 100%. Target MVP untuk dokumen normal: konversi dokumen 10 MB maksimal 60 detik, kompresi PDF maksimal 60 detik, OCR PDF maksimal 120 detik, dan 5 pengguna mengirim request bersamaan; request lainnya masuk antrean. Ini target pengujian, bukan jaminan; OCR dan dokumen kompleks bisa lebih lama.
- **Skalabilitas:** Antrean Redis + ARQ menahan lonjakan permintaan; migrasi ke PostgreSQL dan arsitektur hybrid (VPS + worker Proxmox) disiapkan sebagai jalur scale-up.
- **Privasi data:** Fitur client-side tidak mengunggah file ke server. Untuk fitur backend, file hanya disimpan sementara dan dihapus otomatis setelah lebih dari 30 menit. File pengguna tidak dipakai untuk pelatihan AI, dan isi dokumen tidak dicatat di log; log hanya memuat metadata teknis.
- **Keamanan:** API Key disimpan sebagai hash SHA-256; master API Key tidak boleh ditaruh di kode frontend; Cloudflare Turnstile, rate limit per IP (awal 15 proses/jam), dan validasi request sebagai pengamanan utama web publik, dengan CORS hanya untuk domain sendiri sebagai lapisan tambahan; IP rumah tersembunyi lewat Cloudflare Tunnel.
- **Ketersediaan:** Layanan berjalan terus-menerus (always-on) di container; resource container dipantau lewat monitoring-hub yang sudah ada.
- **Efisiensi sumber daya:** Frontend berupa file statis (RAM mendekati 0 MB); FastAPI sekitar 100 MB RAM saat idle; Redis sekitar 25 MB RAM.
- **Responsivitas & aksesibilitas sentuh:** Target sentuh minimal 40–44 px dan seluruh layout bekerja di layar HP hingga desktop.
- **Konsistensi UI:** Satu Navbar global, satu set design token, dan satu set ikon (`lucide-react`).
- **SEO (pasca-MVP):** Frontend Next.js dipilih agar halaman landing, panduan, dan artikel ramah mesin pencari; interaksi PDF, crop, dan pemrosesan gambar tetap di browser.

## 11. Kebutuhan Teknis (Technical Requirements)

### 11.1 Arsitektur & Platform

- **Frontend:** Next.js (TypeScript) + Tailwind CSS. Halaman diusahakan dirender statis (static export) dan disajikan oleh Nginx; bila fitur Next.js yang membutuhkan server dipakai, frontend berjalan sebagai container Node di belakang Nginx (asumsi pengembang; lihat Bab 14.2).
- **Client-side processing:** Merge, split, extract, rotate, watermark, nomor halaman, crop, sign (pdf-lib, pdf.js); JPG/PNG ↔ PDF, PDF → Markdown; pas foto (MODNet/MediaPipe, jsPDF). Library ini hanya dijalankan di browser (client component), bukan saat render di server.
- **Backend API:** FastAPI (Python 3.12) menerima job berat dan mengembalikan `job_id` untuk polling.
- **Worker:** ARQ + Redis dengan `max_jobs = 2`, menjalankan LibreOffice, Ghostscript, OCRmyPDF, dan pikepdf.
- **Pemisahan akses:** Web publik (CORS ketat + Turnstile + rate limit per IP) dipisahkan dari akses API Key (header `X-API-Key`, middleware, cache hash 5 menit di Redis).

### 11.2 Teknologi / Stack

| Layer | Teknologi | Catatan |
| --- | --- | --- |
| Frontend | Next.js + React (TypeScript) + Tailwind CSS | Keputusan 21 Des 2026, agar siap untuk SEO; mode rendering lihat Bab 14.2 |
| Library frontend | pdf-lib, pdfjs-dist, jspdf, @huggingface/transformers, lucide-react | Ikon seragam memakai lucide-react |
| Backend API | Python 3.12 + FastAPI | Dokumentasi interaktif otomatis di `/docs` |
| Office → PDF | LibreOffice (headless) | Dibatasi concurrency |
| PDF → Word/Excel | pdf2docx, pdfplumber + openpyxl | |
| Kompres PDF | Ghostscript (`gs`), qpdf | |
| Kompres Office | Python zipfile + Pillow | Hanya gambar di `*/media/` |
| Protect / Unlock / Repair | pikepdf (berbasis qpdf) | AES-256 |
| OCR | ocrmypdf + tesseract-ocr (ind + eng) | |
| Antrean & rate limit | Redis + ARQ | |
| Reverse proxy | Nginx | |
| Database | SQLite (WAL); PostgreSQL via SQLAlchemy/SQLModel bila scale-up | |

### 11.3 Hosting & Environment

- **Server:** Proxmox VE 9.2.2 pada host `boocyn`; container LXC dikloning dari template 900 (ubuntu-base-template), misalnya CT 105 `sakuberkas`, dengan 2–3 vCPU, 3–4 GB RAM, swap 1 GB, disk 20–25 GB.
- **Opsi A (dipilih; tanpa biaya VPS):** Docker Compose di CT 105 dengan service `frontend` (Nginx), `api` (FastAPI), `worker` (ARQ + LibreOffice + Ghostscript + OCRmyPDF), `redis`, dan `cloudflared` (Cloudflare Tunnel, tanpa port forwarding).
- **Opsi B (hybrid, ditunda):** VPS murah (1 vCPU / 1 GB) sebagai gateway statis dan reverse proxy, meneruskan `/api/*` ke Proxmox lewat Tailscale atau WireGuard.
- **Storage sementara:** `/tmp/sakuberkas_jobs/{job_id}/`, dibersihkan scheduler setiap 10 menit untuk job berumur lebih dari 30 menit.
- **Monitoring:** Resource CT 105 dipantau lewat container 102 (monitoring-hub), yaitu monitoring Proxmox yang sudah tersedia.
- **Pilihan deployment:** Opsi A. VPS dipertimbangkan bila kebutuhan uptime, trafik, dan jumlah pengguna meningkat.

## 12. Integrasi Pihak Ketiga

| Layanan | Fungsi | Catatan |
| --- | --- | --- |
| Cloudflare Tunnel | Mengekspos aplikasi dari home server tanpa port forwarding, SSL otomatis, proteksi DDoS | Opsi A; batas upload 100 MB |
| Cloudflare Turnstile | CAPTCHA tak terlihat untuk melindungi akses web publik | Gratis |
| Cloudflare Pages | Alternatif hosting frontend statis | Tidak dipakai pada Opsi A |
| Tailscale / WireGuard | Tunnel privat antara VPS gateway dan server Proxmox | Opsi B (ditunda) |
| Hugging Face (model MODNet) | Sumber model AI pemisah background yang dijalankan di browser | Dimuat via `@huggingface/transformers`; MediaPipe sebagai alternatif |
| Google Fonts | Font Inter | Dari design.md |
| AI Summarizer & Translate PDF | Ringkasan dan terjemahan PDF | Fase Lanjutan; penyedia layanan belum ditentukan |

## 13. Fitur Usulan / Fase Lanjutan

- **AI Summarizer PDF.** Meringkas isi PDF secara otomatis. Ditunda ke Fase 2; di prototipe sudah ada kartu nonaktif dengan badge Coming Soon di tab PDF Intelligence (PDFI-2, PDFI-3).
- **Translate PDF.** Menerjemahkan isi PDF ke bahasa lain; berstatus sama dengan AI Summarizer.
- **Ekstraksi informasi dokumen dan tanya jawab berdasarkan isi PDF.** Bagian dari Fase 2 bersama fitur AI lain; membutuhkan integrasi model, biaya API atau infrastruktur tambahan, serta penanganan privasi dokumen yang lebih kompleks.
- **Akun pengguna dan langganan.** Login, paket berbayar, dan kuota per pengguna; membutuhkan migrasi database dari SQLite ke PostgreSQL.
- **Monetisasi API.** Ditunda sampai tersedia data penggunaan dan biaya operasional yang cukup untuk menentukan harga.
- **Blog dan konten SEO.** Landing page per kategori alat, panduan penggunaan setiap fitur, artikel tutorial pengolahan dokumen, dan tips PDF, Office, serta produktivitas digital. Dibutuhkan, tetapi bukan prioritas MVP; Next.js dipilih agar siap untuk itu.
- **Format gambar tambahan.** HEIC, TIFF, dan SVG.
- **Arsitektur hybrid VPS + Proxmox.** VPS sebagai gateway dengan IP statis dan uptime landing page, worker tetap di Proxmox lewat Tailscale/WireGuard (Opsi B di Bab 11).

## 14. Pertanyaan Terbuka / TBD

### 14.1 Keputusan yang Sudah Ditetapkan (21 Desember 2026)

| Topik | Keputusan |
| --- | --- |
| Identitas proyek | Untuk: SakuBerkas (nama kerja sementara). Disusun oleh dan pengembang: Rifqi Arya Putra. |
| Deployment | Opsi A: home server Proxmox + Cloudflare Tunnel. Tanpa biaya VPS bulanan, tanpa buka port router, IP rumah tidak terekspos, domain dan HTTPS sendiri. |
| Batas upload | 50 MB per file (di bawah batas Cloudflare Free 100 MB per request). |
| Rate limit dan kuota | Web publik 15 proses/jam/IP; API Key 30 request/menit dan 500 proses/bulan/key; maksimal 2 job backend bersamaan. CORS bukan pengamanan utama. |
| Kebijakan API Key | Untuk penggunaan pribadi dan integrasi internal, belum dijual. Key disimpan sebagai hash, dokumentasi lewat FastAPI `/docs`. |
| Target performa | Dokumen normal 10 MB: konversi dan kompresi PDF maksimal 60 detik, OCR maksimal 120 detik; 5 pengguna bersamaan; sisanya antre. Target pengujian, bukan jaminan. |
| Format | DOCX, XLSX, PPTX, PDF, JPG, JPEG, PNG, WebP. DOC, XLS, PPT best effort lewat LibreOffice. HEIC, TIFF, SVG di pengembangan berikutnya. |
| Privasi dan kebijakan | Halaman legal wajib sejak MVP. File dihapus maksimal 30 menit setelah pekerjaan selesai, tidak dipakai untuk pelatihan AI, isi dokumen tidak dicatat di log. |
| AI Summarizer dan Translate PDF | Ditunda ke Fase 2. |
| Timeline | 4 minggu untuk MVP, dikerjakan sendiri (rincian di Bab 5). |
| Nama dan brand | SakuBerkas adalah nama kerja. ToolMhs tidak dijadikan sub-brand karena targetnya mahasiswa; SakuBerkas diarahkan sebagai produk independen untuk pengguna umum. |
| Blog SEO dan frontend | Dibutuhkan tetapi bukan prioritas MVP. Frontend memakai Next.js + TypeScript + Tailwind CSS sejak awal; backend Python + FastAPI terpisah. |

### 14.2 Masih Terbuka

- Nama final: ketersediaan domain (`.com`, `.id`, `.app`), username media sosial, merek di PDKI, dan kemiripan berisiko dengan merek lain perlu dicek sebelum peluncuran.
- Domain yang akan dipakai untuk akses publik belum disebut.
- Mode rendering Next.js: static export (disajikan Nginx) atau container Node. Pilihan ini memengaruhi service `frontend` di Docker Compose dan pemakaian RAM.
- Dasar hitung penghapusan file: keputusan privasi menyebut maksimal 30 menit setelah pekerjaan selesai, sedangkan rancangan scheduler menghapus folder berumur lebih dari 30 menit. Perlu satu aturan yang sama, dan job yang masih berjalan tidak boleh terhapus.
- Apakah batas "proses" (15/jam/IP dan 500/bulan/key) hanya untuk proses backend? Asumsi saat ini: ya (Bab 5).
- Naskah halaman legal belum ditulis dan belum ditinjau; perlu diputuskan siapa yang menulis dan meninjaunya sebelum rilis publik.
- Angka awal (rate limit, kuota, target waktu proses) perlu divalidasi lewat uji beban dan keamanan sebelum peluncuran publik.

## 15. Glosarium

- **Client-side:** Proses yang berjalan di browser pengguna sehingga file tidak dikirim ke server.
- **Backend / VPS API:** Proses yang dijalankan oleh server FastAPI di home server atau VPS.
- **Dual-Pane:** Tata letak dua panel (input dan output) dalam satu kartu, seperti pada Konversi Dokumen.
- **Workspace:** Halaman alat terpadu yang menggabungkan banyak fungsi, yaitu Konversi Dokumen, PDF Studio, dan Generator Pas Foto.
- **Job / Antrean (Queue):** Tugas berat yang dimasukkan ke antrean Redis + ARQ dan diproses maksimal 2 sekaligus.
- **Polling:** Frontend memeriksa status job secara berkala lewat `GET /api/v1/jobs/{id}`.
- **API Key:** Kunci akses berformat `sb_live_...` untuk memanggil API; hanya hash-nya yang disimpan.
- **Rate limit:** Pembatasan jumlah permintaan per IP atau per API Key dalam jangka waktu tertentu.
- **Turnstile:** CAPTCHA gratis dan tak terlihat dari Cloudflare.
- **OCR:** Pengenalan teks pada PDF hasil pindai agar dapat dicari dan disalin.
- **Repair PDF:** Rekonstruksi tabel referensi silang (XREF) pada PDF rusak.
- **MODNet / MediaPipe:** Model AI pemisah latar belakang foto yang dijalankan di browser.
- **Mirai (token warna):** Nama palet warna Indigo kustom pada Tailwind, dengan `mirai-500` (#5b6bf0) sebagai warna utama.
- **MVP:** Rilis awal dengan fitur yang wajib ada.
- **Best effort:** Didukung sebisanya tanpa jaminan hasil identik dengan dokumen asli.
- **Static export:** Mode build Next.js yang menghasilkan file statis sehingga dapat disajikan langsung oleh Nginx.

*Dokumen ini merupakan draft sementara dan dapat berubah seiring pembahasan lebih lanjut.*
