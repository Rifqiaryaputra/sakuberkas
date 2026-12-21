import Link from 'next/link';
import { LEGAL_LINKS, NAV_LINKS } from '@/lib/navigation';

const footerLinkClass =
  'hover:text-mirai-600 dark:hover:text-mirai-200 transition-colors';

export function Footer() {
  return (
    <footer className="mt-auto border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-surface-dark">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-900 dark:text-white">
            Saku<span className="text-mirai-500">Berkas</span>
          </span>
          <span aria-hidden="true">&bull;</span>
          <span>&copy; 2026</span>
        </div>
        <nav
          aria-label="Tautan footer"
          className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 font-medium"
        >
          {NAV_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={footerLinkClass}>
              {link.label}
            </Link>
          ))}
          {LEGAL_LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={footerLinkClass}>
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
