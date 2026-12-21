# Design System & UI/UX Specification — SakuBerkas

Dokumen ini merupakan panduan desain resmi (**Design System**) yang diekstrak dari 4 halaman prototipe **SakuBerkas**:
1. **Beranda** (`beranda_localkit.html`)
2. **Konversi Dokumen** (`konversi_dokumen_soft_indigo_style.html`)
3. **PDF Studio** (`pdf_studio_all_in_one_workspace.html`)
4. **Generator Pas Foto** (`generator_pas_foto_soft_indigo_style.html`)

Dokumen ini ditujukan sebagai acuan tunggal (*single source of truth*) saat migrasi ke **Next.js + React + Tailwind CSS** maupun pengembangan fitur baru.

---

## 1. Filosofi Desain & Prinsip UX

* **Soft Indigo Minimalism:** Antarmuka bersih, terang, dan fokus pada alat kerja (*utility-first*). Warna aksen **Indigo (`#5b6bf0`)** dipakai secara terukur untuk aksi utama, status aktif, dan sorotan interaktif.
* **Workspace Terpadu (Zero Page Fatigue):** Belasan fungsi PDF & foto disatukan ke dalam **3 ruang kerja utama** tanpa memecah pengguna ke puluhan halaman terpisah.
* **Live Visual Feedback:** Perubahan pengaturan (watermark, nomor halaman, crop, rotasi, orientasi kertas, ganti background, layout A4) langsung terlihat pada area pratinjau.
* **Mobile-First & Touch-Friendly:** Seluruh elemen interaktif memiliki area sentuh yang nyaman di layar HP, mendukung *touch events* untuk tanda tangan digital, serta menyediakan alternatif tombol (`←`/`→`) untuk *drag-and-drop*.
* **Guardrails & Keamanan Aksi:** Pencegahan kesalahan pengguna melalui validasi format sama (`DARI` = `KE`), modal konfirmasi sebelum menghapus halaman, dan catatan edukasi (*"Hanya mengompres gambar, tata letak & rumus tetap aman"*).

---

## 2. Design Tokens

### A. Palet Warna (*Color System*)

Konfigurasi warna kustom Tailwind (`tailwind.config.js`):

| Token | Hex | Penggunaan Utama |
| :--- | :--- | :--- |
| `mirai-50` | `#eef2ff` | Latar tombol sekunder/subtle, badge, area hover ringan, kartu terpilih (Light) |
| `mirai-100` | `#e0e7ff` | Hover state tombol subtle, ring loading |
| `mirai-200` | `#c7d2fe` | Border aksen halus, teks aksen pada Dark Mode (`dark:text-mirai-200`) |
| `mirai-500` | `#5b6bf0` | **Primary Brand Color** — tombol CTA utama, tab aktif, toggle aktif, ring fokus |
| `mirai-600` | `#4a5ae0` | Hover CTA utama, teks link/aksen pada Light Mode, awal gradien judul |
| `mirai-700` | `#3f4cc8` | Teks kontras tinggi di atas latar `mirai-50` |
| `canvas-light` | `#f7f8fc` | Latar belakang utama halaman (*Light Mode*) |
| `canvas-dark` | `#0e1117` | Latar belakang utama halaman & input nested (*Dark Mode*) |
| `surface-dark` | `#161a23` | Latar kartu utama, navbar, dan modal (*Dark Mode*) |

**Warna Netral & Semantik (Tailwind Default):**
* **Surface Light:** `#ffffff` (`bg-white`)
* **Border:** `border-slate-200/80` (Light) / `dark:border-slate-800` (Dark); border input `border-slate-200 dark:border-slate-700`
* **Teks Utama:** `text-slate-900` (Light) / `dark:text-white` (Dark)
* **Teks Sekunder:** `text-slate-500` (Light) / `dark:text-slate-400` (Dark)
* **Sukses / Selesai:** `emerald-500` / `emerald-600` (badge *Selesai*, estimasi kompresi, status *Client-side*)
* **Destruktif / Hapus / Error:** `rose-500` / `rose-600` (tombol hapus, modal konfirmasi hapus, peringatan kapasitas penuh)
* **Peringatan / Coming Soon / Terkunci:** `amber-500` / `amber-600` (peringatan format sama, badge *Coming Soon*, badge *Terkunci*)

### B. Tipografi

* **Font Family:** `'Inter', system-ui, sans-serif` (Google Fonts, bobot `400`, `500`, `600`, `700`, `800`).
* **Antialiasing:** `antialiased` diterapkan pada `<body>`.

| Elemen | Kelas Tailwind | Keterangan |
| :--- | :--- | :--- |
| Hero H1 (Beranda) | `text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.15]` | Kata kunci disorot gradien `from-mirai-600 to-mirai-500 bg-clip-text text-transparent` |
| Hero H1 (Workspace) | `text-2xl sm:text-4xl font-extrabold tracking-tight` | Judul halaman alat |
| Section / Card Title | `text-sm` atau `text-lg font-bold` | Judul panel kontrol atau kartu alat |
| Body Copy | `text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed` | Subjudul & deskripsi |
| Micro Label / Badge | `text-[10px]` – `text-[11px] font-semibold` | Label form kecil, metadata file, badge status |

### C. Radius, Elevasi & Spacing

* **Container Max Width:** `max-w-6xl` (Beranda, PDF Studio, Pas Foto) dan `max-w-5xl` (Konversi Dokumen).
* **Border Radius:**
  * Kartu Workspace & Modal: `rounded-2xl` (`16px`)
  * Tombol, Input, Sub-kartu, Icon Container: `rounded-xl` (`12px`)
  * Tombol Aksi Ringkas & Input Compact: `rounded-lg` (`8px`)
  * Badge, Toggle, Tombol Swap: `rounded-full`
* **Elevasi (Shadow):**
  * Kartu utama: `shadow-[0_1px_3px_rgba(15,23,42,0.04)]` (sangat halus, bergantung pada border tipis)
  * Tombol Primary: `shadow-sm shadow-mirai-500/20`
  * Modal: `shadow-2xl` dengan backdrop `bg-slate-900/50 backdrop-blur-[2px]`
  * Toast: `shadow-lg`

### D. Dark / Light Mode

* Strategi: `darkMode: 'class'` pada tag `<html>`.
* Persistensi: Disimpan di `localStorage` dengan key **`konversi_theme`** (`'dark'` | `'light'`) agar sinkron di seluruh halaman.
* Transisi: `transition-colors duration-200` pada `<body>` dan komponen interaktif.

---

## 3. Pustaka Komponen UI Bersama (*Shared Components*)

### 1. Tombol (*Buttons*)
* **Primary CTA:** `h-11 px-4 rounded-xl bg-mirai-500 hover:bg-mirai-600 text-white text-sm font-semibold shadow-sm shadow-mirai-500/20`
  * *Disabled:* `disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-600 disabled:cursor-not-allowed`
* **Dark Contrast CTA (Aksi Akhir / Unduh):** `h-11 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold`
* **Subtle / Soft Indigo:** `bg-mirai-50 dark:bg-mirai-500/15 hover:bg-mirai-100 text-mirai-600 dark:text-mirai-200`
* **Outline / Secondary:** `border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200`
* **Destructive:** `bg-rose-600 hover:bg-rose-700 text-white` (solid) atau `border-rose-200/80 bg-rose-50/60 text-rose-600` (subtle).

### 2. Form & Kontrol Pilihan
* **Input & Select:** `h-10 sm:h-9 px-3 text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500`
* **Filename Input dengan Ekstensi Terkunci:** Wrapper `flex items-center rounded-xl border overflow-hidden` dengan `<input>` di kiri dan `<span>` ekstensi (`.pdf`, `.docx`, dll.) berlatar `bg-slate-50 dark:bg-slate-800 border-l` di kanan.
* **Toggle Switch:** Menggunakan `peer sr-only` dengan track `w-9 h-5 rounded-full bg-slate-200 dark:bg-slate-700 peer-checked:bg-mirai-500` dan knob putih `w-4 h-4`.
* **Radio Card (`.radio-card`) & Swatch Card (`.bg-swatch-card`):** Menggunakan CSS `:has(input:checked)` untuk mengubah border menjadi `#5b6bf0` dan latar menjadi `#eef2ff` (Light) atau `rgba(91,107,240,0.14)` (Dark).

### 3. Dropzone Unggah File
* Border putus-putus `border-2 border-dashed border-slate-200 dark:border-slate-700 rounded-2xl`.
* Ikon utama di dalam wadah `w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200`.
* *Hover / Dragover state:* Border berubah ke `border-mirai-500` dengan latar `bg-mirai-50/40 dark:bg-mirai-500/10`.

### 4. Toast Notification
* Posisi tetap di pojok kanan bawah (`fixed bottom-5 right-5 z-50 pointer-events-none`).
* Gaya kontras terbalik (*inverted pill*): `bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl px-4 py-3 text-xs sm:text-sm font-medium shadow-lg`.
* Indikator status berupa titik bulat `w-2 h-2 rounded-full` (`mirai-500` untuk info, `emerald-400` untuk sukses, `rose-400` untuk error).
* Hilang otomatis setelah `2.4s – 3.4s`.

### 5. Modal Dialog
* Overlay penuh layar `fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]`.
* Kartu modal selalu memiliki `max-h-[90vh] overflow-y-auto` dengan header `sticky top-0` agar aman di layar ponsel pendek.

---

## 4. Spesifikasi Halaman & Arsitektur Layout

### Halaman 1: Beranda (`beranda_localkit.html`)
* **Sticky Navbar (`h-16`):** Brand `SakuBerkas` di kiri, 3 tautan utama (*Konversi Dokumen*, *PDF Studio*, *Generator Pas Foto*) di tengah (desktop), serta tombol Tema + Hamburger menu (mobile) di kanan.
* **Hero Section:** Badge pill status, Headline H1 besar dengan gradien Soft Indigo, deskripsi ringkas, dan 2 tombol CTA (*Mulai Pilih Alat* + *Buka PDF Studio*).
* **Grid 3 Workspace (`grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6`):**
  * Setiap kartu menampilkan ikon `w-12 h-12`, badge kategori (`Dual-Pane`, `All-in-One`, `AI Background`), deskripsi, *feature tags* (`rounded-lg`), dan footer aksi dengan panah animasi `group-hover:translate-x-1`.
* **Highlight Keunggulan:** 1 kartu lebar (`rounded-2xl`) berisi 3 kolom keunggulan (*Ringkas*, *Privasi*, *Mobile & Desktop*).
* **Footer:** Minimalis 1 baris (`SakuBerkas • © 2026` di kiri, 3 tautan cepat di kanan). Tambahkan tautan Kebijakan Privasi dan Syarat & Ketentuan (halaman legal wajib sejak MVP).

### Halaman 2: Konversi Dokumen (`konversi_dokumen_soft_indigo_style.html`)
* **Konsep:** *Dual-Pane* ala Google Translate di dalam 1 kartu utama (`max-w-5xl`).
* **Top Format Bar:** Dropdown `DARI` (termasuk *Deteksi Otomatis*) — tombol bundar `⇄ Swap` di tengah — dropdown `KE` beraksen `bg-mirai-50 text-mirai-700`.
* **Body 2 Kolom (`grid-cols-1 md:grid-cols-2`):**
  * **Panel Kiri (Input):** Dropzone *empty state* (dengan tombol *Coba pakai file sampel*) → *filled state* (kartu file, badge ekstensi, tombol hapus, petunjuk ganti file) + tombol **Konversi Sekarang** dengan validasi otomatis jika format `DARI === KE`.
  * **Panel Kanan (Output):** 3 state terpisah:
    1. `idle` (placeholder instruksi)
    2. `loading` (spinner + *progress bar* + keterangan engine `Browser` vs `VPS API`)
    3. `done` (kartu ringkasan hijau emerald + badge `Client-side`/`VPS API`, input **Rename File Hasil**, toggle **Kompres Ukuran** dengan 3 level *Ringan/Sedang/Maksimal* + catatan aman untuk Office, dan tombol **Unduh Hasil Konversi**).

### Halaman 3: PDF Studio (`pdf_studio_all_in_one_workspace.html`)
* **Konsep:** *All-in-One Workspace* (`max-w-6xl`) dengan 1 kartu terpadu.
* **File Info Bar:** Nama file aktif, badge `🔒 Terkunci` (jika diproteksi), jumlah halaman & ukuran, serta tombol `Upload / Ganti PDF`.
* **4 Tab Navigasi Horizontal (`.no-scrollbar`):**
  1. **Atur Halaman:** Gabung/Sisipkan PDF (pilih posisi: akhir, awal, setelah halaman terpilih), Ekstrak Halaman Terpilih, Split PDF berdasarkan rentang (`1-3, 5`).
  2. **Edit & Watermark:** Toggle Watermark + input teks *live*, Toggle Nomor Halaman (grid posisi 3×3 visual, margin, angka awal, rentang halaman, format teks), tombol **Crop PDF** & **Sign PDF**.
  3. **Optimasi & Keamanan:** Kompres PDF (3 level + estimasi ukuran), Password PDF (*Protect* / *Unlock*), OCR PDF & Repair PDF.
  4. **PDF Intelligence:** AI Summarizer & Translate PDF (badge `Coming Soon`, nonaktif), PDF to Markdown (badge `Client`, aktif).
* **Layout 12 Kolom (`lg:grid-cols-12`):**
  * **Kiri (`lg:col-span-8`):** Toolbar aksi cepat per-halaman (`Pilih semua`, `Putar 90°`, `Landscape`, `Hapus`) + Grid thumbnail halaman (`grid-cols-2 sm:grid-cols-3`) yang mendukung *drag-and-drop*, tombol geser mobile (`←`/`→`), serta *live overlay* (rotasi, kertas landscape isi tegak, garis crop, watermark, tanda tangan, nomor halaman).
  * **Kanan (`lg:col-span-4`):** Panel pengaturan kontekstual sesuai tab aktif + **Bottom Export Bar** persisten (input nama file `.pdf` + tombol **Proses & Unduh PDF**).
* **4 Modal Interaktif:**
  1. `confirmDeleteModal` (`max-w-sm`): Konfirmasi penghapusan halaman terpilih.
  2. `mergeModal` (`max-w-md`): Pilih posisi sisipan + upload multi-PDF / sampel.
  3. `cropModal` (`max-w-lg`): Pratinjau area potong + input margin atas/bawah/kiri/kanan (%).
  4. `signModal` (`max-w-3xl`): Pratinjau halaman besar di kiri dengan elemen tanda tangan *draggable* (mouse & touch) + slider ukuran; panel kanan berisi mode *Gambar* (canvas + 3 warna tinta) & *Ketik Teks* + target halaman.

### Halaman 4: Generator Pas Foto (`generator_pas_foto_soft_indigo_style.html`)
* **Konsep:** *2-Step Guided Workspace* (`max-w-6xl`, layout `lg:grid-cols-12` bagi dua 6/6).
* **Kolom Kiri (Stepper & Pengaturan):**
  * **Tab Stepper:** `1. Foto & Background` → `2. Ukuran & Layout A4`.
  * **Tahap 1:** Dropzone unggah foto + Grid 5 pilihan background (`Asli`, `Merah #db1514`, `Biru #0054a6`, `Putih #ffffff`, `Custom Color Picker`) + indikator loading AI (`Xenova/modnet` / `MediaPipe`) + tombol lanjut ke Tahap 2.
  * **Tahap 2:** 4 *Radio Card* ukuran (`2×3`, `3×4` Populer, `4×6`, `Mix / Campur`), panel input kuantitas khusus mode Mix (+ peringatan kapasitas A4 penuh), 3 pilihan mode warna cetak (`Full Color`, `Hitam Putih`, `½ Warna ½ BW`), dan tombol kembali ke Tahap 1.
* **Kolom Kanan (Pratinjau Adaptif):**
  * *Empty state* → *Tahap 1:* Pratinjau pas foto satuan HD (`max-w-[260px]`) + tombol hapus & tombol **Download Pas Foto Satuan (HD)** → *Tahap 2:* Pratinjau kanvas A4 300 DPI (`#preview-canvas`) + tombol **Download PDF A4 (Siap Print)** & **JPG Satuan**.

### Halaman 5: Halaman Legal (usulan, belum ada prototipe HTML)
* **Konsep:** Halaman teks statis bergaya dokumen untuk Kebijakan Privasi, Syarat & Ketentuan, Kebijakan Penggunaan, dan Informasi Penghapusan File.
* **Layout:** Navbar dan footer global; kartu `rounded-2xl` dengan `max-w-3xl`; H1 `text-2xl sm:text-4xl font-extrabold tracking-tight`; isi `text-sm leading-relaxed` dengan warna teks sekunder sesuai Design Tokens.

---

## 5. Panduan Responsivitas & Mobile UX

1. **Grid Adaptif:**
   * Semua layout split (`2 kolom`, `8/4`, `6/6`) otomatis menumpuk vertikal (`grid-cols-1`) di bawah breakpoint `md` / `lg` dengan garis pemisah `divide-y lg:divide-y-0 lg:divide-x`.
   * Grid thumbnail PDF Studio menggunakan `grid-cols-2` di mobile dan `sm:grid-cols-3` di tablet/desktop.
2. **Target Sentuh Minimum:**
   * Tombol header, tab, dan input di mobile menggunakan tinggi minimal `h-10` (`40px`) hingga `min-h-[44px]`, dan tombol aksi utama `h-11` (`44px`).
3. **Navigasi Horizontal Bersih:**
   * Tab dan bar aksi cepat memakai `overflow-x-auto no-scrollbar` agar tidak mematahkan layout dan tetap nyaman digeser jari.
4. **Interaksi Layar Sentuh:**
   * Elemen kanvas tanda tangan (`#signCanvas`) dan area drag (`#signStage`, `#draggableSignature`) menggunakan `touch-none` agar halaman tidak ikut ter-scroll saat pengguna menggambar atau menggeser tanda tangan.

---

## 6. Catatan Implementasi Saat Migrasi ke React/Next.js

* **Penyatuan Header Global:** Pada prototipe HTML terpisah, `beranda_localkit.html` memakai *Sticky Navbar* lengkap dengan 3 link halaman, sedangkan 3 halaman workspace memakai header ringkas. Saat migrasi ke React, gunakan **satu komponen `<Navbar />` global** yang identik dengan Beranda (disertai indikator *active route* `bg-mirai-50 text-mirai-600`) agar perpindahan antar 3 workspace selalu konsisten dari halaman mana pun.
* **Ikon:** Prototipe Beranda, Konversi, dan PDF Studio menggunakan *inline SVG* (gaya Heroicons outline `stroke-width="2"`), sedangkan Pas Foto masih memuat FontAwesome untuk ikon. Saat migrasi ke React, seragamkan seluruh ikon menggunakan **`lucide-react`** agar ukuran bundle lebih ringan dan ketebalan garis seragam.
* **Next.js (keputusan 21 Desember 2026):** Komponen yang memakai `localStorage` (tema), `pdf-lib`, `pdfjs-dist`, `jspdf`, atau `@huggingface/transformers` harus berupa client component. Terapkan class `dark` pada `<html>` sebelum hydrate agar tidak terjadi flicker.
