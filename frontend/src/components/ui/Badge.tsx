import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type BadgeVariant = 'indigo' | 'emerald' | 'amber' | 'rose' | 'slate';
export type BadgeSize = 'sm' | 'md';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  indigo: 'bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200',
  emerald:
    'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  amber: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
  rose: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-300',
  slate: 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300',
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-[10px]',
  md: 'px-2.5 py-1 text-[11px]',
};

export interface BadgeProps {
  children: ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  className?: string;
}

export function Badge({
  children,
  variant = 'indigo',
  size = 'md',
  dot = false,
  className,
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
    >
      {dot ? <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" /> : null}
      {children}
    </span>
  );
}
