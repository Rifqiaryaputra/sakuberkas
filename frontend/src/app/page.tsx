import Link from 'next/link';
import { ScanLine } from 'lucide-react';
import { SakuHero3D } from '@/components/home/SakuHero3D';

const HIGHLIGHTS = [
  {
    title: 'Ringkas Tanpa Banyak Halaman',
    description:
      'Belasan alat terpisah diringkas menjadi 4 alat utama: Konversi Dokumen, PDF Studio, Generator Pas Foto, dan Scan Dokumen dari kamera HP. Bersih, cepat, dan mudah digunakan di desktop maupun HP.',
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

export default function HomePage() {
  return (
    <main id="top" className="flex-1 w-full">
      <SakuHero3D />

      {/* Shortcut Scan Dokumen */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5">
        <div className="flex justify-center">
          <Link
            href="/scan-dokumen"
            className="inline-flex min-h-[44px] max-w-full items-center justify-center gap-2 rounded-full border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-surface-dark/80 px-4 py-2 text-center text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 shadow-sm transition-colors hover:border-mirai-300 hover:text-mirai-600 dark:hover:text-mirai-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
          >
            <ScanLine className="w-4 h-4 shrink-0 text-mirai-500" aria-hidden="true" />
            <span>
              Butuh pindai berkas dari kamera HP?{' '}
              <span className="text-mirai-600 dark:text-mirai-200">Buka Scan Dokumen →</span>
            </span>
          </Link>
        </div>
      </div>

      {/* KEUNGGULAN SAKUBERKAS */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <section className="pt-4 sm:pt-6 pb-16">
          <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800 md:py-8">
            {HIGHLIGHTS.map((highlight) => (
              <div key={highlight.title} className="py-6 md:py-0 md:px-8 first:pl-0">
                <h3 className="font-bold text-slate-900 dark:text-white">{highlight.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {highlight.description}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
