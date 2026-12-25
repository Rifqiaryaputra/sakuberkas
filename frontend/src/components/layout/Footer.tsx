import Link from 'next/link';
import { LEGAL_LINKS, NAV_LINKS } from '@/lib/navigation';

const footerLinkClass =
  'hover:text-mirai-600 dark:hover:text-mirai-200 transition-colors';

const columnTitleClass =
  'text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white mb-3';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800/80 bg-white/70 dark:bg-surface-dark/60">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-8">
          <div className="col-span-2 lg:col-span-4">
            <Link
              href="/"
              className="inline-block rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
            >
              <img
                src="/logo-light.png"
                alt="SakuBerkas"
                width={4370}
                height={832}
                className="h-7 w-auto dark:hidden"
              />
              <img
                src="/logo-dark.png"
                alt="SakuBerkas"
                width={4468}
                height={896}
                className="h-7 w-auto hidden dark:block"
              />
            </Link>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm mt-3">
              Alat pengolah dokumen praktis, cepat, dan aman langsung dari browser. Tanpa ribet,
              tanpa menyimpan berkas Anda.
            </p>
          </div>

          <div className="col-span-1 lg:col-span-3">
            <h3 className={columnTitleClass}>Fitur</h3>
            <ul className="space-y-2.5 text-sm text-slate-500 dark:text-slate-400">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={footerLinkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <h3 className={columnTitleClass}>Informasi</h3>
            <ul className="space-y-2.5 text-sm text-slate-500 dark:text-slate-400">
              <li>
                <Link href="/faq" className={footerLinkClass}>
                  FAQ
                </Link>
              </li>
              <li>
                <Link href="/tentang" className={footerLinkClass}>
                  Tentang
                </Link>
              </li>
              <li>
                <Link href="/kontak" className={footerLinkClass}>
                  Kontak
                </Link>
              </li>
            </ul>
          </div>

          <div className="col-span-2 sm:col-span-1 lg:col-span-3">
            <h3 className={columnTitleClass}>Legal &amp; Privasi</h3>
            <ul className="space-y-2.5 text-sm text-slate-500 dark:text-slate-400">
              {LEGAL_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={footerLinkClass}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 dark:text-slate-500">
          <p>&copy; 2026 SakuBerkas. Semua hak dilindungi.</p>
          <p>Dibuat untuk produktivitas harian.</p>
        </div>
      </div>
    </footer>
  );
}
