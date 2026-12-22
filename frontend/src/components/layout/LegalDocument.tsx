import Link from 'next/link';
import type { ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, FileText } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';

interface LegalDocumentProps {
  title: string;
  description: string;
  updatedAt: string;
  children: ReactNode;
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white">
        {title}
      </h2>
      <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {children}
      </div>
    </section>
  );
}

export function LegalList({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc pl-5 space-y-2 marker:text-mirai-400">
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </ul>
  );
}

export function LegalDocument({
  title,
  description,
  updatedAt,
  children,
}: LegalDocumentProps) {
  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="mb-5">
        <Link href="/" className={buttonVariants({ variant: 'outline', size: 'md' })}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Kembali ke Beranda
        </Link>
      </div>

      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <Badge variant="amber" dot>
            Draf
          </Badge>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Terakhir diperbarui: {updatedAt}
          </span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-3">
          {title}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </header>

      <div
        role="note"
        aria-label="Status draf halaman legal"
        className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 p-4 sm:p-5"
      >
        <div className="w-10 h-10 shrink-0 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-200 flex items-center justify-center">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
            Draf untuk ditinjau pemilik layanan sebelum rilis publik
          </p>
          <p className="text-xs sm:text-sm text-amber-800/90 dark:text-amber-100/80 leading-relaxed">
            Naskah ini disusun mengikuti kebutuhan produk SakuBerkas dan belum
            merupakan nasihat hukum. Pemilik layanan wajib meninjau, melengkapi
            identitas/kontak resmi, dan meminta pemeriksaan ahli hukum sebelum
            dipublikasikan.
          </p>
        </div>
      </div>

      <article className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 sm:p-8 space-y-7 sm:space-y-8">
        {children}
      </article>

      <div className="mt-7 flex flex-col sm:flex-row gap-3">
        <Link href="/" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
          <FileText className="w-4 h-4" aria-hidden="true" />
          Kembali ke Beranda
        </Link>
        <Link href="/penghapusan-file" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          Informasi Penghapusan File
        </Link>
      </div>
    </main>
  );
}
