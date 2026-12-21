# Technical Decisions

Catatan keputusan implementasi yang diambil saat pengembangan. Format: tanggal, fase, keputusan, alasan.

## 2026-12-22 — Fase 1: Frontend Shell

- **Next.js static export (`output: 'export'`)** — Seluruh Fase 1 hanya butuh halaman statis, tema di `localStorage`, dan komponen client. Tidak ada fitur server yang diperlukan. Hasil build ada di `frontend/out/` dan siap disajikan Nginx (Fase 6). `trailingSlash: true` dipakai agar setiap rute menjadi folder dengan `index.html` sehingga konfigurasi Nginx sederhana.
- **Tailwind CSS v3 + `tailwind.config.js`** — Sesuai `design.md` dan instruksi Fase 1: `darkMode: 'class'`, token `mirai-*`, `canvas-light`, `canvas-dark`, `surface-dark`, dan font Inter lewat `next/font/google`. Kelas `dark` diterapkan sebelum hydrate dengan script `next/script` (`strategy="beforeInteractive"`) untuk mencegah flicker.
- **Tema default terang** — Key `localStorage` tetap `konversi_theme` (`'dark' | 'light'`). Bila belum ada pilihan tersimpan, tema terang dipakai (mengikuti perilaku prototipe), bukan preferensi sistem.
- **Tidak ada `mirai-300` / `mirai-400`** — Prototipe memakai `border-mirai-300` dan `hover:border-mirai-400`, tetapi `design.md` hanya mendefinisikan 50, 100, 200, 500, 600, 700. Implementasi memakai token yang tersedia (`border-mirai-200`, `dark:border-mirai-500/50`).
- **Navbar global** — Satu `<Navbar />` di `app/layout.tsx` untuk semua halaman. Rute aktif ditandai `bg-mirai-50 text-mirai-600` (ditambah varian gelap). Tautan ke rute yang belum ada di prototipe (`konversi-dokumen`, `pdf-studio`, `pas-foto`) dipetakan sesuai `task-instruction.md`.
- **Toast** — `ToastProvider` + hook `useToast()` di `app/layout.tsx`; durasi tampil acak 2400–3400 ms (rentang PRD NAV-7), dengan animasi keluar 220 ms.
- **Rute legal berupa placeholder** — Footer sudah menautkan `/privasi`, `/syarat-ketentuan`, `/kebijakan-penggunaan`, dan `/penghapusan-file` sesuai PRD NAV-5/LEGL-6. Karena halaman legal baru ditulis di Fase 6, rute tersebut dibuat sebagai placeholder agar tidak ada tautan mati; isinya diganti pada Fase 6.
- **Rute placeholder workspace** — `/konversi-dokumen`, `/pdf-studio`, dan `/pas-foto` berisi judul, deskripsi, dan fitur yang direncanakan, tanpa logika simulasi dari prototipe. Logika nyata ditambahkan di Fase 2, 3, dan 5.
- **Postbuild `scripts/normalize-static-export.mjs`** — Workaround bug Next.js 16 saat static export di Windows: payload RSC (`__next.<route>/__PAGE__.txt`) ditulis sebagai folder bertingkat, padahal client meminta file datar (`__next.<route>.__PAGE__.txt`), sehingga prefetch 404. Script meratakan file tersebut setelah `next build`; tidak berpengaruh di Linux/Docker (no-op).
- **Tombol/komponen UI** — Semua ikon memakai `lucide-react`. Komponen bersama ada di `src/components/ui/`; `Button` mengekspor `buttonVariants()` agar bisa dipakai pada `<Link>` tanpa membungkus tombol di dalam anchor.
