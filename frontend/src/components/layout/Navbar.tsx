'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowRight, Menu, X } from 'lucide-react';
import { NAV_LINKS } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { ThemeToggle } from '@/components/theme/ThemeToggle';

function isActiveRoute(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Navbar() {
  const pathname = usePathname();
  // Tie the open drawer to the current path so navigation closes it automatically.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const menuOpen = openPath === pathname;

  useEffect(() => {
    if (!menuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenPath(null);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 w-full bg-white/85 dark:bg-surface-dark/85 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 transition-colors">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="inline-flex items-center shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
        >
          <img
            src="/logo-light.png"
            alt="SakuBerkas"
            width={4370}
            height={832}
            className="h-8 sm:h-9 w-auto dark:hidden"
          />
          <img
            src="/logo-dark.png"
            alt="SakuBerkas"
            width={4468}
            height={896}
            className="h-8 sm:h-9 w-auto hidden dark:block"
          />
        </Link>

        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-1 xl:gap-1.5">
          {NAV_LINKS.map((link) => {
            const active = isActiveRoute(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'px-2.5 xl:px-3.5 py-2 rounded-xl text-xs xl:text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                  active
                    ? 'bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200'
                    : 'text-slate-600 dark:text-slate-300 hover:text-mirai-600 dark:hover:text-mirai-200 hover:bg-mirai-50/70 dark:hover:bg-mirai-500/15',
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpenPath(menuOpen ? null : pathname)}
            aria-label={menuOpen ? 'Tutup Menu' : 'Buka Menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
            className="md:hidden w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
          >
            {menuOpen ? (
              <X className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Menu className="w-5 h-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          id="mobile-menu"
          aria-label="Navigasi mobile"
          className="md:hidden border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-surface-dark px-4 py-3 space-y-1.5 shadow-lg"
        >
          {NAV_LINKS.map((link) => {
            const active = isActiveRoute(pathname, link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpenPath(null)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center justify-between px-3.5 py-3 rounded-xl text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                  active
                    ? 'bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-mirai-50 dark:hover:bg-mirai-500/15 hover:text-mirai-600 dark:hover:text-mirai-200',
                )}
              >
                <span>{link.label}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              </Link>
            );
          })}
        </nav>
      ) : null}
    </header>
  );
}
