import Link from 'next/link';
import { ArrowLeft, FileText } from 'lucide-react';
import { buttonVariants } from '@/components/ui/Button';

interface LegalPlaceholderProps {
  title: string;
  description: string;
}

export function LegalPlaceholder({ title, description }: LegalPlaceholderProps) {
  return (
    <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="text-center mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-3">
          {title}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 sm:p-8">
        <div className="w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center mb-4">
          <FileText className="w-6 h-6" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-2">
          Naskah legal sedang disusun
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-6">
          Halaman ini disiapkan sebagai rute resmi sejak Fase 1. Isi dokumen legal akan
          ditulis dan ditinjau pada Fase 6 sebelum rilis publik.
        </p>
        <Link href="/" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Kembali ke Beranda
        </Link>
      </section>
    </main>
  );
}
