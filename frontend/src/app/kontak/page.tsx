import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, HelpCircle, Mail, ShieldAlert } from 'lucide-react';
import { ContactEmailCard } from '@/components/kontak/ContactEmailCard';

const KONTAK_TITLE = 'Kontak SakuBerkas — Hubungi Kami';
const KONTAK_DESCRIPTION =
  'Hubungi SakuBerkas untuk pertanyaan, laporan bug, atau usulan fitur baru melalui email resmi boocyncode@gmail.com.';
const KONTAK_URL = 'https://sakuberkas.id/kontak';

export const metadata: Metadata = {
  title: { absolute: KONTAK_TITLE },
  description: KONTAK_DESCRIPTION,
  alternates: {
    canonical: KONTAK_URL,
  },
  openGraph: {
    type: 'website',
    locale: 'id_ID',
    url: KONTAK_URL,
    siteName: 'SakuBerkas',
    title: KONTAK_TITLE,
    description: KONTAK_DESCRIPTION,
  },
  twitter: {
    card: 'summary',
    title: KONTAK_TITLE,
    description: KONTAK_DESCRIPTION,
  },
};

const BUG_REPORT_TIPS = [
  {
    label: 'Nama halaman',
    detail: 'Contoh: Konversi Dokumen, PDF Studio, atau Generator Pas Foto.',
  },
  {
    label: 'Perangkat & browser',
    detail: 'Contoh: Android 14 / Chrome 130 atau Windows 11 / Edge.',
  },
  {
    label: 'Jenis file',
    detail: 'Sebutkan format dan ukuran, misalnya "PDF 2 MB hasil scan".',
  },
];

export default function KontakPage() {
  return (
    <main className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-14">
      <header className="mb-8 sm:mb-10">
        <div className="inline-flex items-center gap-2 rounded-full border border-mirai-200 bg-mirai-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-mirai-600 dark:border-mirai-500/30 dark:bg-mirai-500/15 dark:text-mirai-200">
          <Mail className="h-3.5 w-3.5" aria-hidden="true" />
          Kontak
        </div>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-4xl">
          Hubungi <span className="text-mirai-500">Kami</span>
        </h1>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-500 dark:text-slate-400 sm:text-base">
          Punya pertanyaan, menemukan bug, atau ingin mengusulkan fitur baru?
          Silakan hubungi kami melalui email.
        </p>
      </header>

      <ContactEmailCard />

      <section className="mt-6 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-surface-dark sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 dark:text-white sm:text-lg">
              Tips Melapor Bug
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
              Sertakan informasi berikut agar kami bisa cepat menelusuri masalah.
            </p>
          </div>
        </div>

        <ul className="mt-5 space-y-3">
          {BUG_REPORT_TIPS.map((tip) => (
            <li
              key={tip.label}
              className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-canvas-dark/40"
            >
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {tip.label}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
                {tip.detail}
              </p>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400 sm:text-sm">
          Jangan pernah mengirim dokumen atau data pribadi/rahasia seperti KTP,
          nomor rekening, atau kata sandi. Kami tidak membutuhkannya untuk
          menelusuri laporan Anda.
        </p>
      </section>

      <section className="mt-6">
        <Link
          href="/faq"
          className="group flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 transition-colors hover:border-mirai-300 hover:bg-mirai-50/60 dark:border-slate-800 dark:bg-canvas-dark/40 dark:hover:border-mirai-500/40 dark:hover:bg-mirai-500/10"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-mirai-500 ring-1 ring-slate-200/80 dark:bg-surface-dark dark:ring-slate-700">
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-slate-800 transition-colors group-hover:text-mirai-600 dark:text-slate-100 dark:group-hover:text-mirai-200">
              Cek FAQ terlebih dahulu
            </span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
              Siapa tahu jawaban pertanyaan Anda sudah tersedia di sana.
            </span>
          </span>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-mirai-500 dark:text-slate-500"
            aria-hidden="true"
          />
        </Link>
      </section>
    </main>
  );
}
