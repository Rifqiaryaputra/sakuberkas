import { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export interface WorkspacePlaceholderProps {
  title: ReactNode;
  description: string;
  icon: ReactNode;
  phaseNote: string;
  features: string[];
  maxWidthClassName?: string;
}

export function WorkspacePlaceholder({
  title,
  description,
  icon,
  phaseNote,
  features,
  maxWidthClassName = 'max-w-6xl',
}: WorkspacePlaceholderProps) {
  return (
    <main className={cn('flex-1 w-full mx-auto px-4 sm:px-6 py-8 sm:py-12', maxWidthClassName)}>
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-3">
          {title}
        </h1>
        <p className="text-sm sm:text-[15px] text-slate-500 dark:text-slate-400 leading-relaxed">
          {description}
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] p-6 sm:p-10">
        <div className="max-w-lg mx-auto flex flex-col items-center text-center">
          <div className="w-14 h-14 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center mb-4">
            {icon}
          </div>
          <Badge variant="indigo" dot>
            Placeholder Fase 1
          </Badge>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-3 mb-2">
            Kerangka halaman siap dikembangkan
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-5">
            {phaseNote}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-7">
            {features.map((feature) => (
              <span
                key={feature}
                className="px-2.5 py-1 rounded-lg bg-slate-100/80 dark:bg-canvas-dark text-[11px] font-medium text-slate-600 dark:text-slate-300"
              >
                {feature}
              </span>
            ))}
          </div>

          <Link
            href="/"
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Kembali ke Beranda
          </Link>
        </div>
      </section>
    </main>
  );
}
