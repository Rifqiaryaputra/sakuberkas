import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowUpRight,
  Camera,
  FileText,
  HelpCircle,
  ImagePlus,
  SlidersHorizontal,
} from 'lucide-react';
import {
  FaqAccordion,
  type FaqCategory,
} from '@/components/faq/FaqAccordion';

const FAQ_TITLE = 'FAQ — Pertanyaan Umum seputar SakuBerkas';
const FAQ_DESCRIPTION =
  'Temukan jawaban seputar cara konversi dokumen, edit PDF, buat pas foto 3×4/4×6 siap cetak A4, scan dokumen dari HP, serta privasi file di SakuBerkas.';
const FAQ_URL = 'https://sakuberkas.id/faq';

export const metadata: Metadata = {
  title: { absolute: FAQ_TITLE },
  description: FAQ_DESCRIPTION,
  alternates: {
    canonical: FAQ_URL,
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: FAQ_URL,
    siteName: 'SakuBerkas',
    title: FAQ_TITLE,
    description: FAQ_DESCRIPTION,
  },
  twitter: {
    card: 'summary',
    title: FAQ_TITLE,
    description: FAQ_DESCRIPTION,
  },
};

const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: 'umum-privasi',
    title: 'Umum & Privasi',
    items: [
      {
        question: 'Apakah SakuBerkas benar-benar gratis dan tanpa watermark?',
        answer:
          'Ya. Semua fitur utama SakuBerkas dapat dipakai gratis tanpa perlu berlangganan, dan kami tidak menambahkan watermark paksa pada hasil konversi, PDF, pas foto, maupun hasil scan. Watermark hanya muncul jika Anda sendiri mengaktifkannya di Modal Edit Hasil Scan. Karena layanan ini gratis, fitur berat yang memakai server bisa memiliki antrean atau batas kapasitas wajar agar tetap stabil untuk semua pengguna.',
      },
      {
        question: 'Apakah file yang saya unggah disimpan di server?',
        answer:
          'Tergantung jenis fiturnya. Proses yang berjalan di browser seperti konversi gambar ke PDF, PDF ke gambar/Markdown, editor PDF dasar, generator pas foto, dan scan dokumen diproses langsung di perangkat Anda sehingga file tidak dikirim ke server. Fitur berat seperti konversi Office, kompresi PDF, OCR, protect/unlock PDF, repair, serta AI Summarizer & Translate mengunggah file sementara ke server agar bisa diproses, lalu file dihapus otomatis maksimal 30 menit setelah pekerjaan selesai. Kami tidak memakai file Anda untuk pelatihan AI.',
      },
      {
        question: 'Apakah saya harus login atau membuat akun?',
        answer:
          'Tidak. Anda bisa langsung membuka ruang kerja yang dibutuhkan tanpa registrasi atau login. SakuBerkas belum memiliki akun pengguna, sehingga riwayat berkas dan pengaturan tidak disinkronkan antarperangkat. Preferensi tema dan API Key yang Anda masukkan sendiri hanya disimpan di browser perangkat tersebut.',
      },
    ],
  },
  {
    id: 'konversi-dokumen',
    title: 'Konversi Dokumen',
    items: [
      {
        question:
          'Format file apa saja yang didukung dan berapa batas ukurannya?',
        answer:
          'Konversi Dokumen mendukung PDF, Word (.doc/.docx), Excel (.xls/.xlsx), PowerPoint (.ppt/.pptx), gambar JPG/JPEG, PNG, WebP, dan Markdown (.md). Ukuran file maksimal 50 MB per berkas. Format asal dan tujuan yang sama tidak bisa dikonversi karena tidak ada perubahan yang perlu dilakukan. Sebagian konversi ringan berjalan langsung di browser, sedangkan konversi Office dan gambar tertentu diproses di server dan bisa masuk antrean saat layanan sedang sibuk.',
      },
      {
        question: 'Mengapa hasil konversi PDF ke Word/Excel terkadang sedikit bergeser?',
        answer:
          'Konversi bekerja dengan membaca ulang isi PDF lalu menyusunnya kembali dalam format dokumen yang berbeda, jadi hasilnya tidak selalu identik dengan tampilan aslinya. PDF memang dirancang untuk mengunci tata letak, sedangkan Word dan Excel fleksibel terhadap pengaturan halaman, font, serta lebar kolom. Tata letak yang rumit seperti kolom ganda, tabel bertingkat, atau PDF hasil scan gambar biasanya paling terasa pergeserannya. Untuk hasil terbaik, gunakan PDF dengan teks asli (bukan hasil scan) dan periksa kembali dokumen setelah dikonversi.',
      },
    ],
  },
  {
    id: 'pdf-studio',
    title: 'PDF Studio',
    items: [
      {
        question:
          'Bisakah saya menggabungkan, memisah, dan memberi tanda tangan PDF langsung di HP?',
        answer:
          'Bisa. PDF Studio dirancang nyaman dipakai di HP maupun desktop. Anda dapat menggabungkan beberapa PDF, memisah atau memilih halaman, mengatur urutan, memutar, memotong, menghapus, serta menambahkan tanda tangan langsung dari layar sentuh. Beberapa fitur berat seperti kompresi, proteksi password, OCR, dan fitur AI membutuhkan koneksi internet karena diproses di server, sementara operasi dasar tetap berjalan di browser.',
      },
      {
        question:
          'Apa maksud fitur ubah kertas ke Landscape tanpa memutar isi teks?',
        answer:
          'Fitur ini mengubah orientasi lembar halaman menjadi landscape tanpa memutar teks atau gambar 90 derajat. Isi halaman tetap tegak dan kemudian disesuaikan agar muat di kertas yang lebih lebar. Ini berguna untuk dokumen dengan tabel lebar atau gambar mendatar supaya tidak perlu membaca halaman dengan kepala dimiringkan. Selalu cek pratinjau sebelum menyimpan atau mengekspor PDF.',
      },
      {
        question: 'Bagaimana cara kerja fitur AI Summarizer & Translate PDF?',
        answer:
          'Fitur ini membaca teks yang berhasil diekstrak dari PDF, lalu mengirimkannya ke layanan AI (Gemini) melalui server SakuBerkas untuk dibuat ringkasan atau diterjemahkan ke bahasa tujuan. Hasilnya berupa Markdown yang dapat diunduh, bukan PDF dengan tata letak asli yang diedit ulang. Kualitasnya bergantung pada kejelasan teks di PDF, dan hasil AI tetap perlu diperiksa karena bisa saja ada istilah atau konteks yang kurang tepat. Hindari memakai fitur ini untuk dokumen yang sangat sensitif bila Anda tidak nyaman dengan pemrosesan di server.',
      },
    ],
  },
  {
    id: 'generator-pas-foto',
    title: 'Generator Pas Foto',
    items: [
      {
        question:
          'Apakah ukuran pas foto 2×3, 3×4, dan 4×6 di sini presisi untuk cetak & CPNS?',
        answer:
          'Generator Pas Foto memakai ukuran fisik 2×3 cm, 3×4 cm, dan 4×6 cm dengan resolusi cetak yang bisa Anda pilih (misalnya 300 dpi), lalu menyusunnya ke kertas A4 siap cetak. Ukurannya presisi untuk kebutuhan cetak umum. Namun syarat pendaftaran CPNS atau instansi bisa berbeda-beda, terutama soal latar belakang, proporsi wajah, dan ukuran file. Selalu cocokkan hasil akhir dengan aturan resmi instansi yang Anda tuju sebelum mengunggah.',
      },
      {
        question: 'Bagaimana cara mengompres pas foto agar di bawah 200 KB?',
        answer:
          'Pada langkah pengaturan sebelum mengunduh, isi kolom Batas ukuran berkas (KB) dengan angka 200. Saat unduh, sistem akan menurunkan kualitas JPEG secara bertahap sampai ukuran file mendekati atau di bawah batas tersebut, lalu ukuran akhirnya ditampilkan dalam notifikasi. Jika hasilnya masih dirasa terlalu besar atau kualitasnya terlalu turun, coba gunakan ukuran foto yang lebih kecil atau periksa kembali hasil unduhan sebelum dikirim ke portal pendaftaran.',
      },
      {
        question:
          'Apakah saya bisa mengganti warna latar merah/biru atau menghapus latar jadi transparan?',
        answer:
          'Bisa. Setelah foto diunggah dan latar dipisahkan, Anda dapat memilih latar merah, biru, warna kustom, atau menghapus latar menjadi transparan dalam format PNG. Pemisahan latar otomatis bekerja paling rapi pada foto dengan pencahayaan merata dan latar yang cukup kontras; rambut tipis atau latar yang ramai bisa menyisakan bagian yang perlu dirapikan dengan memilih latar polos sebagai gantinya.',
      },
    ],
  },
  {
    id: 'scan-dokumen',
    title: 'Scan Dokumen',
    items: [
      {
        question: 'Mengapa kamera tidak bisa diakses saat membuka halaman Scan Dokumen?',
        answer:
          'Akses kamera membutuhkan koneksi aman (HTTPS), izin dari browser, dan perangkat yang memiliki kamera. Jika izin sebelumnya ditolak, buka pengaturan situs di browser lalu izinkan kamera untuk sakuberkas.id, kemudian muat ulang halaman. Beberapa browser dalam aplikasi (in-app browser) atau mode privat juga membatasi kamera. Sebagai alternatif, Anda selalu bisa mengimpor foto dokumen dari galeri untuk diproses dengan alur yang sama.',
      },
      {
        question:
          'Apakah hasil scan bisa disimpan sebagai gambar (JPG/PNG) dan diberi watermark?',
        answer:
          'Bisa. Di ruang kerja Scan Dokumen, hasil scan dapat diekspor ke PDF, JPG, atau PNG. Melalui Modal Edit Hasil Scan Anda dapat memutar halaman, memilih filter, memilih ukuran kertas dan orientasi untuk PDF, serta menambahkan watermark teks dengan pola Tunggal atau Berulang dan mengatur transparansinya. Watermark otomatis ikut tergambar di hasil ekspor, dan Anda bisa menerapkannya ke semua halaman sekaligus.',
      },
    ],
  },
];

const QUICK_LINKS = [
  {
    href: '/konversi-dokumen',
    label: 'Konversi Dokumen',
    description: 'Ubah PDF, Word, Excel, dan gambar',
    icon: FileText,
  },
  {
    href: '/pdf-studio',
    label: 'PDF Studio',
    description: 'Gabung, pisah, edit, dan tanda tangan PDF',
    icon: SlidersHorizontal,
  },
  {
    href: '/pas-foto',
    label: 'Generator Pas Foto',
    description: 'Pas foto 2×3, 3×4, 4×6 siap cetak A4',
    icon: ImagePlus,
  },
  {
    href: '/scan-dokumen',
    label: 'Scan Dokumen',
    description: 'Scan dari kamera atau galeri jadi PDF',
    icon: Camera,
  },
];

const faqJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ_CATEGORIES.flatMap((category) =>
    category.items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  ),
};

export default function FaqPage() {
  return (
    <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <header className="mb-8 sm:mb-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-mirai-200 bg-mirai-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-mirai-600 dark:border-mirai-500/30 dark:bg-mirai-500/15 dark:text-mirai-200">
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Pusat Bantuan
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Pertanyaan Umum (<span className="text-mirai-500">FAQ</span>)
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-500 dark:text-slate-400 sm:text-base">
          Segala hal yang perlu Anda ketahui tentang penggunaan Konversi Dokumen,
          PDF Studio, Generator Pas Foto, Scan Dokumen, serta keamanan berkas
          Anda.
        </p>
      </header>

      <FaqAccordion categories={FAQ_CATEGORIES} />

      <section className="mt-10 sm:mt-12">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-surface-dark sm:p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200">
              <HelpCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Masih belum menemukan jawaban?
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Kembali langsung ke ruang kerja yang Anda butuhkan. Semua fitur
                bisa dicoba tanpa akun.
              </p>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {QUICK_LINKS.map((link) => {
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="group flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-mirai-300 hover:bg-mirai-50/60 dark:border-slate-800 dark:bg-canvas-dark/40 dark:hover:border-mirai-500/40 dark:hover:bg-mirai-500/10"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-mirai-500 ring-1 ring-slate-200/80 dark:bg-surface-dark dark:ring-slate-700">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-800 transition-colors group-hover:text-mirai-600 dark:text-slate-100 dark:group-hover:text-mirai-200">
                      {link.label}
                    </span>
                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {link.description}
                    </span>
                  </span>
                  <ArrowUpRight
                    className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-mirai-500 dark:text-slate-500"
                    aria-hidden="true"
                  />
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    </main>
  );
}
