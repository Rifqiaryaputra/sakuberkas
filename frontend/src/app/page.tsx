import Link from 'next/link';
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  ChevronDown,
  FileText,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';

interface WorkspaceCardData {
  href: string;
  icon: LucideIcon;
  badge: string;
  badgeVariant: BadgeVariant;
  title: string;
  description: string;
  tags: string[];
  action: string;
}

const WORKSPACES: WorkspaceCardData[] = [
  {
    href: '/konversi-dokumen',
    icon: ArrowLeftRight,
    badge: 'Dual-Pane',
    badgeVariant: 'indigo',
    title: 'Konversi Dokumen',
    description:
      'Ubah format PDF, Word, Excel, PowerPoint, JPG, PNG, hingga TXT secara bebas seperti Google Translate.',
    tags: ['Tukar Format', 'Rename Hasil', 'Kompres Ukuran'],
    action: 'Buka Konverter',
  },
  {
    href: '/pdf-studio',
    icon: FileText,
    badge: 'All-in-One',
    badgeVariant: 'emerald',
    title: 'PDF Studio',
    description:
      'Satu ruang kerja lengkap untuk gabung, sisipkan, pisah, putar, ubah kertas landscape, watermark, crop, hingga tanda tangan digital.',
    tags: ['Merge & Split', 'Sign & Crop', 'Watermark', 'Protect'],
    action: 'Buka PDF Studio',
  },
  {
    href: '/pas-foto',
    icon: Camera,
    badge: 'AI Background',
    badgeVariant: 'amber',
    title: 'Generator Pas Foto',
    description:
      'Ganti warna background pas foto otomatis dengan AI, pilih ukuran 2×3, 3×4, 4×6, atau campur ke lembar A4 siap cetak 300 DPI.',
    tags: ['Merah / Biru', 'Mix Ukuran', 'PDF A4 300 DPI'],
    action: 'Buat Pas Foto',
  },
];

const HIGHLIGHTS: Array<{
  icon: LucideIcon;
  iconClassName: string;
  title: string;
  description: string;
}> = [
  {
    icon: Zap,
    iconClassName: 'bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200',
    title: 'Ringkas Tanpa Banyak Halaman',
    description:
      'Belasan alat terpisah diringkas menjadi 3 ruang kerja utama yang bersih, cepat, dan mudah digunakan di desktop maupun HP.',
  },
  {
    icon: ShieldCheck,
    iconClassName: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    title: 'Privasi & Keamanan Terjaga',
    description:
      'Mayoritas proses berjalan langsung di perangkat Anda, tanpa menyimpan file pribadi secara permanen.',
  },
  {
    icon: Smartphone,
    iconClassName: 'bg-sky-50 dark:bg-sky-500/15 text-sky-600 dark:text-sky-400',
    title: 'Nyaman di Mobile & Desktop',
    description:
      'Mendukung sentuhan layar untuk mengurutkan halaman, tanda tangan digital, hingga pratinjau langsung pas foto A4.',
  },
];

export default function HomePage() {
  return (
    <main id="top" className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6">
      {/* HERO */}
      <section className="pt-12 sm:pt-16 pb-10 sm:pb-14 text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-mirai-50 dark:bg-mirai-500/15 border border-mirai-200/70 dark:border-mirai-500/30 text-mirai-600 dark:text-mirai-200 text-xs font-semibold mb-5">
          <span className="w-1.5 h-1.5 rounded-full bg-mirai-500" />
          <span>3 Workspace Terpadu • Cepat, Gratis &amp; Tanpa Ribet</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.15] mb-4">
          Semua Alat Dokumen &amp; Pas Foto,{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Dalam Satu Tempat
          </span>
        </h1>

        <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 leading-relaxed max-w-xl mx-auto mb-8">
          Tidak perlu berpindah puluhan halaman. Konversi format file, kelola dokumen PDF
          secara menyeluruh, hingga buat pas foto A4 siap cetak langsung dari browser Anda.
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <a
            href="#pilih-alat"
            className={buttonVariants({
              variant: 'primary',
              size: 'lg',
              className: 'w-full sm:w-auto px-6',
            })}
          >
            <span>Mulai Pilih Alat</span>
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </a>
          <Link
            href="/pdf-studio"
            className={buttonVariants({
              variant: 'outline',
              size: 'lg',
              className: 'w-full sm:w-auto px-6',
            })}
          >
            Buka PDF Studio
          </Link>
        </div>
      </section>

      {/* 3 MAIN WORKSPACE CARDS */}
      <section id="pilih-alat" className="pb-14 sm:pb-20 scroll-mt-24">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {WORKSPACES.map((workspace) => {
            const Icon = workspace.icon;
            return (
              <Link
                key={workspace.href}
                href={workspace.href}
                className="group bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 hover:border-mirai-200 dark:hover:border-mirai-500/50 rounded-2xl p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)] hover:shadow-md transition-all flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-5">
                    <div className="w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center group-hover:scale-105 transition-transform">
                      <Icon className="w-6 h-6" aria-hidden="true" />
                    </div>
                    <Badge variant={workspace.badgeVariant}>{workspace.badge}</Badge>
                  </div>

                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2 group-hover:text-mirai-600 dark:group-hover:text-mirai-200 transition-colors">
                    {workspace.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-5">
                    {workspace.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mb-6">
                    {workspace.tags.map((tag) => (
                      <span
                        key={tag}
                        className="px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-canvas-dark text-[11px] font-medium text-slate-600 dark:text-slate-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs font-semibold text-mirai-600 dark:text-mirai-200">
                  <span>{workspace.action}</span>
                  <ArrowRight
                    className="w-4 h-4 transition-transform group-hover:translate-x-1"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* HIGHLIGHTS */}
      <section className="pb-16 sm:pb-20">
        <div className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl p-6 sm:p-8 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-8">
            {HIGHLIGHTS.map((highlight) => {
              const Icon = highlight.icon;
              return (
                <div key={highlight.title} className="flex items-start gap-3.5">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${highlight.iconClassName}`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                      {highlight.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {highlight.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </main>
  );
}
