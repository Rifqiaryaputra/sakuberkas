import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, SlidersHorizontal } from 'lucide-react';
import { buttonVariants } from '@/components/ui/Button';

export const metadata: Metadata = {
  title: 'Halaman Tidak Ditemukan',
  description:
    'Maaf, halaman yang Anda cari mungkin telah dipindahkan atau alamatnya salah.',
  robots: {
    index: false,
    follow: true,
  },
};

export default function NotFound() {
  return (
    <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-14 flex flex-col items-center justify-center text-center min-h-[60vh]">
      <p
        aria-hidden="true"
        className="text-7xl sm:text-8xl font-extrabold tracking-tight text-mirai-500"
      >
        404
      </p>
      <h1 className="mt-4 text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        Halaman tidak ditemukan
      </h1>
      <p className="mt-3 max-w-md text-sm sm:text-base leading-relaxed text-slate-500 dark:text-slate-400">
        Maaf, halaman yang Anda cari mungkin telah dipindahkan atau alamatnya
        salah.
      </p>

      <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full sm:w-auto">
        <Link href="/" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Beranda
        </Link>
        <Link
          href="/pdf-studio"
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Buka PDF Studio
        </Link>
      </div>
    </main>
  );
}
