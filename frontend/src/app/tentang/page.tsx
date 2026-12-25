import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowRight,
  Camera,
  FileText,
  ImagePlus,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui/Button';

const TENTANG_TITLE = 'Tentang SakuBerkas — Alat Dokumen Gratis Tanpa Login';
const TENTANG_DESCRIPTION =
  'Kenali SakuBerkas: kumpulan alat pengolah dokumen praktis, gratis, tanpa login, dan tanpa watermark untuk pelajar, mahasiswa, pencari kerja, dan umum di Indonesia.';
const TENTANG_URL = 'https://sakuberkas.id/tentang';

export const metadata: Metadata = {
  title: { absolute: TENTANG_TITLE },
  description: TENTANG_DESCRIPTION,
  alternates: {
    canonical: TENTANG_URL,
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: TENTANG_URL,
    siteName: 'SakuBerkas',
    title: TENTANG_TITLE,
    description: TENTANG_DESCRIPTION,
  },
  twitter: {
    card: 'summary',
    title: TENTANG_TITLE,
    description: TENTANG_DESCRIPTION,
  },
};

const PILLARS = [
  {
    title: 'Konversi Dokumen',
    description:
      'Ubah PDF, Word, Excel, PowerPoint, gambar, dan Markdown ke format yang Anda butuhkan tanpa aplikasi tambahan.',
    href: '/konversi-dokumen',
    icon: FileText,
  },
  {
    title: 'PDF Studio',
    description:
      'Gabungkan, pisah, putar, beri tanda tangan, hingga kompres dan lindungi PDF langsung dari browser.',
    href: '/pdf-studio',
    icon: SlidersHorizontal,
  },
  {
    title: 'Generator Pas Foto',
    description:
      'Buat pas foto 2x3, 3x4, dan 4x6 dengan latar merah, biru, atau transparan, lalu susun siap cetak di kertas A4.',
    href: '/pas-foto',
    icon: ImagePlus,
  },
  {
    title: 'Scan Dokumen',
    description:
      'Scan dokumen dengan kamera HP atau impor dari galeri, rapikan hasilnya, lalu ekspor ke PDF, JPG, atau PNG.',
    href: '/scan-dokumen',
    icon: Camera,
  },
];

const QUICK_LINKS = [
  {
    href: '/faq',
    label: 'FAQ',
    description: 'Jawaban atas pertanyaan yang sering diajukan.',
  },
  {
    href: '/privasi',
    label: 'Kebijakan Privasi',
    description: 'Cara kami menangani file dan data Anda.',
  },
  {
    href: '/kontak',
    label: 'Kontak',
    description: 'Kirim pertanyaan, laporan bug, atau usulan fitur.',
  },
];

export default function TentangPage() {
  return (
    <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-14">
      <header className="mb-8 sm:mb-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-mirai-200 bg-mirai-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-mirai-600 dark:border-mirai-500/30 dark:bg-mirai-500/15 dark:text-mirai-200">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Tentang Kami
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Tentang <span className="text-mirai-500">SakuBerkas</span>
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-500 dark:text-slate-400 sm:text-base">
          SakuBerkas lahir dari kebutuhan sederhana: mengolah dokumen harian
          seharusnya cepat, gratis, dan tidak merepotkan. Kami menghadirkan
          kumpulan alat pengolah dokumen praktis untuk pelajar, mahasiswa,
          pencari kerja, dan masyarakat umum di Indonesia — tanpa login, tanpa
          watermark, dan bisa dipakai langsung dari browser.
        </p>
      </header>

      <section className="mb-8 sm:mb-10">
        <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
          Empat Pilar Utama
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Link
                key={pillar.href}
                href={pillar.href}
                className="group rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors hover:border-mirai-300 hover:bg-mirai-50/40 dark:border-slate-800 dark:bg-surface-dark dark:hover:border-mirai-500/40 dark:hover:bg-mirai-500/10"
              >
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 transition-colors group-hover:text-mirai-600 dark:text-white dark:group-hover:text-mirai-200 sm:text-base">
                      {pillar.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
                      {pillar.description}
                    </p>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mb-8 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-surface-dark sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
              Komitmen Privasi &amp; Keamanan
            </h2>
            <div className="mt-2 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              <p>
                Sebagian besar proses di SakuBerkas berjalan langsung di browser
                Anda (client-side). Untuk fitur tersebut, file tidak dikirim ke
                server kami sama sekali.
              </p>
              <p>
                Fitur yang memerlukan proses server, seperti konversi Office,
                kompresi PDF, OCR, atau perlindungan PDF, hanya memproses file
                Anda secara sementara. File akan dihapus otomatis setelah
                pekerjaan selesai dan tidak kami gunakan untuk keperluan lain.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
          Jelajahi Lebih Lanjut
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {QUICK_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-mirai-300 hover:bg-mirai-50/60 dark:border-slate-800 dark:bg-canvas-dark/40 dark:hover:border-mirai-500/40 dark:hover:bg-mirai-500/10"
            >
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-800 transition-colors group-hover:text-mirai-600 dark:text-slate-100 dark:group-hover:text-mirai-200">
                  {link.label}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                  {link.description}
                </span>
              </span>
              <ArrowRight
                className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-mirai-500 dark:text-slate-500"
                aria-hidden="true"
              />
            </Link>
          ))}
        </div>
      </section>

      <div className="mt-8">
        <Link href="/" className={buttonVariants({ variant: 'outline', size: 'md' })}>
          Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
