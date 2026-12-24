import Link from 'next/link';
import { ArrowRight, ChevronDown } from 'lucide-react';

interface WorkspaceCardData {
  href: string;
  title: string;
  description: string;
  tags: string[];
  action: string;
  illustration: 'konversi' | 'pdf' | 'pasFoto';
}

const WORKSPACES: WorkspaceCardData[] = [
  {
    href: '/konversi-dokumen',
    title: 'Konversi Dokumen',
    description:
      'Ubah format PDF, Word, Excel, PowerPoint, JPG, PNG, hingga TXT secara bebas seperti Google Translate.',
    tags: ['Tukar Format', 'Rename Hasil', 'Kompres Ukuran'],
    action: 'Buka Konverter',
    illustration: 'konversi',
  },
  {
    href: '/pdf-studio',
    title: 'PDF Studio',
    description:
      'Satu ruang kerja lengkap untuk gabung, sisipkan, pisah, putar, ubah kertas landscape, watermark, crop, hingga tanda tangan digital.',
    tags: ['Merge & Split', 'Sign & Crop', 'Watermark', 'Protect'],
    action: 'Buka PDF Studio',
    illustration: 'pdf',
  },
  {
    href: '/pas-foto',
    title: 'Generator Pas Foto',
    description:
      'Ganti warna background pas foto otomatis dengan AI, pilih ukuran 2×3, 3×4, 4×6, atau campur ke lembar A4 siap cetak 300 DPI.',
    tags: ['Merah / Biru', 'Mix Ukuran', 'PDF A4 300 DPI'],
    action: 'Buat Pas Foto',
    illustration: 'pasFoto',
  },
];

const HIGHLIGHTS = [
  {
    title: 'Ringkas Tanpa Banyak Halaman',
    description:
      'Belasan alat terpisah diringkas menjadi 3 ruang kerja utama yang bersih, cepat, dan mudah digunakan di desktop maupun HP.',
  },
  {
    title: 'Privasi & Keamanan Terjaga',
    description:
      'Mayoritas proses berjalan langsung di perangkat Anda, tanpa menyimpan file pribadi secara permanen.',
  },
  {
    title: 'Nyaman di Mobile & Desktop',
    description:
      'Mendukung sentuhan layar untuk mengurutkan halaman, tanda tangan digital, hingga pratinjau langsung pas foto A4.',
  },
];

function MiniDocLines({ className = '' }: { className?: string }) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700" />
      <div className="h-1.5 w-4/5 rounded-full bg-slate-200 dark:bg-slate-700" />
      <div className="h-1.5 w-3/5 rounded-full bg-slate-200 dark:bg-slate-700" />
    </div>
  );
}

function PocketHeroIllustration() {
  return (
    <div className="relative mx-auto h-[340px] w-full max-w-lg">
      <Link
        href="/konversi-dokumen"
        className="slip absolute left-[2%] top-12 h-64 w-[31%] -rotate-6 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-800 sm:p-4"
      >
        <span className="inline-block rounded-md bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 sm:text-[11px]">
          DOCX
        </span>
        <span className="mt-2 block text-xs font-bold leading-snug text-slate-900 dark:text-white sm:text-sm">
          Konversi Dokumen
        </span>
        <span className="mt-3 block h-1.5 w-full rounded bg-slate-100 dark:bg-slate-700" />
        <span className="mt-1.5 block h-1.5 w-2/3 rounded bg-slate-100 dark:bg-slate-700" />
      </Link>

      <Link
        href="/pdf-studio"
        className="slip absolute left-[34.5%] top-2 z-[1] h-64 w-[31%] rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-800 sm:p-4"
      >
        <span className="inline-block rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 sm:text-[11px]">
          PDF
        </span>
        <span className="mt-2 block text-xs font-bold leading-snug text-slate-900 dark:text-white sm:text-sm">
          PDF Studio
        </span>
        <span className="mt-3 block h-1.5 w-full rounded bg-slate-100 dark:bg-slate-700" />
        <span className="mt-1.5 block h-1.5 w-2/3 rounded bg-slate-100 dark:bg-slate-700" />
      </Link>

      <Link
        href="/pas-foto"
        className="slip absolute right-[2%] top-12 h-64 w-[31%] rotate-6 rounded-2xl border border-slate-200 bg-white p-3 shadow-xl shadow-slate-900/10 dark:border-slate-700 dark:bg-slate-800 sm:p-4"
      >
        <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 sm:text-[11px]">
          JPG
        </span>
        <span className="mt-2 block text-xs font-bold leading-snug text-slate-900 dark:text-white sm:text-sm">
          Generator Pas Foto
        </span>
        <span className="mt-3 block h-1.5 w-full rounded bg-slate-100 dark:bg-slate-700" />
        <span className="mt-1.5 block h-1.5 w-2/3 rounded bg-slate-100 dark:bg-slate-700" />
      </Link>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-48" aria-hidden="true">
        <svg
          viewBox="0 0 500 200"
          preserveAspectRatio="none"
          className="h-full w-full drop-shadow-2xl"
        >
          <path
            d="M0 0H150C165 45 205 62 250 62S335 45 350 0H500V110C500 162 458 200 405 200H95C42 200 0 162 0 110Z"
            fill="#4F5FE0"
          />
          <path
            d="M16 16H138C158 62 200 80 250 80S342 62 362 16H484V108C484 152 450 184 402 184H98C50 184 16 152 16 108Z"
            fill="none"
            stroke="#C3CBFF"
            strokeWidth="2"
            strokeDasharray="7 7"
          />
        </svg>
        <span className="absolute inset-x-0 bottom-10 text-center text-2xl font-extrabold tracking-tight text-white">
          SakuBerkas
        </span>
      </div>
    </div>
  );
}

function KonversiIllustration() {
  return (
    <div className="relative flex h-full w-full items-center justify-center" aria-hidden="true">
      <div className="flex -rotate-3 flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-surface-dark">
        <span className="text-[9px] font-bold tracking-wide text-rose-500">PDF</span>
        <MiniDocLines className="w-12" />
      </div>

      <div className="z-10 -mx-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-mirai-500 text-white shadow-md shadow-mirai-500/30">
        <ArrowRight className="h-4 w-4" />
      </div>

      <div className="flex rotate-3 flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-surface-dark">
        <span className="text-[9px] font-bold tracking-wide text-sky-500">DOCX</span>
        <MiniDocLines className="w-12" />
      </div>
    </div>
  );
}

function PdfStudioIllustration() {
  return (
    <div className="relative flex h-full w-full items-center justify-center" aria-hidden="true">
      <div className="absolute -rotate-6 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-700 dark:bg-surface-dark">
        <span className="text-[9px] font-bold text-rose-500">PDF</span>
        <MiniDocLines className="mt-2 w-11" />
      </div>
      <div className="absolute rotate-6 translate-x-5 rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm dark:border-slate-700 dark:bg-surface-dark">
        <span className="text-[9px] font-bold text-rose-500">PDF</span>
        <MiniDocLines className="mt-2 w-11" />
      </div>
      <div className="relative z-10 scale-110 rounded-lg border-2 border-mirai-500 bg-white p-2.5 shadow-md dark:bg-surface-dark">
        <span className="text-[9px] font-bold text-rose-500">PDF</span>
        <MiniDocLines className="mt-2 w-11" />
      </div>
    </div>
  );
}

function PasFotoIllustration() {
  return (
    <div className="rounded-lg bg-white p-2.5 shadow-sm dark:bg-surface-dark" aria-hidden="true">
      <div className="grid grid-cols-3 gap-1.5">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className={`flex h-11 w-8 flex-col items-center justify-end rounded-sm ${
              index < 3 ? 'bg-rose-500' : 'bg-sky-500'
            }`}
          >
            <div className="h-3.5 w-3.5 rounded-full bg-white/85" />
            <div className="mt-0.5 h-3 w-6 rounded-t-full bg-white/85" />
          </div>
        ))}
      </div>
    </div>
  );
}

function CardIllustration({ type }: { type: WorkspaceCardData['illustration'] }) {
  if (type === 'konversi') return <KonversiIllustration />;
  if (type === 'pdf') return <PdfStudioIllustration />;
  return <PasFotoIllustration />;
}

export default function HomePage() {
  return (
    <main id="top" className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-6">
      {/* SPLIT HERO */}
      <section className="grid grid-cols-1 items-center gap-10 pb-12 pt-6 sm:pb-16 sm:pt-10 lg:grid-cols-12 lg:gap-12">
        <div className="overflow-hidden lg:col-span-6">
          <p className="text-xs font-semibold tracking-wide text-mirai-600 dark:text-mirai-200">
            3 Workspace Terpadu • Cepat, Gratis &amp; Tanpa Ribet
          </p>

          <h1 className="mt-4 text-3xl font-extrabold leading-[1.15] tracking-tight text-slate-900 dark:text-white sm:text-5xl">
            Semua Alat Dokumen &amp; Pas Foto,{' '}
            <span className="text-mirai-500">Dalam Satu Saku</span>
          </h1>

          <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-500 dark:text-slate-400 sm:text-base">
            Tidak perlu berpindah puluhan halaman. Konversi format file, kelola dokumen PDF
            secara menyeluruh, hingga buat pas foto A4 siap cetak langsung dari browser Anda.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <a
              href="#daftar-alat"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-mirai-500 px-5 text-sm font-semibold text-white transition-colors hover:bg-mirai-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40 focus-visible:ring-offset-2"
            >
              <span>Mulai Pilih Alat</span>
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link
              href="/pdf-studio"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40 dark:border-slate-700 dark:bg-surface-dark dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Buka PDF Studio
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <PocketHeroIllustration />
        </div>
      </section>

      {/* FITUR */}
      <section id="daftar-alat" className="scroll-mt-24 pb-4">
        <h2 className="mb-6 text-xl font-bold text-slate-900 dark:text-white sm:text-2xl">
          Pilih alat yang Anda butuhkan
        </h2>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3 sm:gap-6">
          {WORKSPACES.map((workspace) => (
            <Link
              key={workspace.href}
              href={workspace.href}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white transition-all hover:border-mirai-300 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40 dark:border-slate-800 dark:bg-surface-dark dark:hover:border-mirai-500/50"
            >
              <div className="flex h-40 items-center justify-center border-b border-slate-100 bg-mirai-50/70 p-5 dark:border-slate-800/80 dark:bg-canvas-dark/60">
                <CardIllustration type={workspace.illustration} />
              </div>

              <div className="flex flex-1 flex-col p-5 sm:p-6">
                <h3 className="text-lg font-bold text-slate-900 transition-colors group-hover:text-mirai-600 dark:text-white dark:group-hover:text-mirai-200">
                  {workspace.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
                  {workspace.description}
                </p>

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {workspace.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="mt-auto flex items-center justify-between pt-5 text-sm font-semibold text-mirai-600 dark:text-mirai-200">
                  <span>{workspace.action}</span>
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* KEUNGGULAN */}
      <section className="mt-14 grid grid-cols-1 gap-8 border-t border-slate-200/80 pb-16 pt-8 dark:border-slate-800/80 md:grid-cols-3 sm:pb-20">
        {HIGHLIGHTS.map((highlight) => (
          <div key={highlight.title}>
            <h3 className="mb-1.5 text-sm font-bold text-slate-900 dark:text-white">
              {highlight.title}
            </h3>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
              {highlight.description}
            </p>
          </div>
        ))}
      </section>
    </main>
  );
}
