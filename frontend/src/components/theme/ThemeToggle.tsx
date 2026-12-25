'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme/ThemeProvider';
import { cn } from '@/lib/utils';

interface ThemeToggleProps {
  className?: string;
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const { toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title="Ganti Tema"
      aria-label="Ganti tema terang atau gelap"
      className={cn(
        'w-10 h-10 min-w-[40px] min-h-[40px] lg:w-9 lg:h-9 lg:min-w-0 lg:min-h-0 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center transition-colors shadow-[0_1px_2px_rgba(15,23,42,0.03)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
        className,
      )}
    >
      {/* CSS-driven icons avoid any hydration flicker before theme state resolves. */}
      <Moon className="w-4 h-4 block dark:hidden" aria-hidden="true" />
      <Sun className="w-4 h-4 hidden dark:block" aria-hidden="true" />
    </button>
  );
}
