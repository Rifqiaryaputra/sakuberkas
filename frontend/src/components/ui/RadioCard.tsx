'use client';

import { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface RadioCardProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'checked' | 'title'> {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  title?: ReactNode;
  description?: ReactNode;
  badge?: ReactNode;
  icon?: ReactNode;
  indicatorClassName?: string;
  children?: ReactNode;
}

export function RadioCard({
  checked,
  onCheckedChange,
  title,
  description,
  badge,
  icon,
  indicatorClassName,
  children,
  className,
  disabled,
  ...props
}: RadioCardProps) {
  return (
    <label
      className={cn(
        'radio-card relative flex items-start p-3.5 border rounded-xl cursor-pointer transition-all',
        disabled && 'opacity-60 cursor-not-allowed',
        className,
      )}
    >
      <input
        type="radio"
        className="sr-only"
        checked={checked}
        onChange={(event) => onCheckedChange?.(event.target.checked)}
        disabled={disabled}
        {...props}
      />
      <span
        aria-hidden="true"
        className={cn(
          'custom-radio-dot w-4 h-4 rounded-full border-2 border-slate-300 dark:border-slate-600 mr-3.5 mt-0.5 transition-colors shrink-0',
          indicatorClassName,
        )}
      />
      <span className="flex-1 min-w-0">
        {children ?? (
          <>
            {title ? (
              <span className="block text-sm font-bold text-slate-900 dark:text-white">
                {title}
              </span>
            ) : null}
            {description ? (
              <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {description}
              </span>
            ) : null}
          </>
        )}
      </span>
      {icon ? <span className="ml-2 shrink-0">{icon}</span> : null}
      {badge ? <span className="ml-2 shrink-0">{badge}</span> : null}
    </label>
  );
}
