'use client';

import { forwardRef, InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface FilenameInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> {
  value: string;
  onValueChange: (value: string) => void;
  extension: string;
  containerClassName?: string;
  suffixClassName?: string;
}

export const FilenameInput = forwardRef<HTMLInputElement, FilenameInputProps>(
  function FilenameInput(
    {
      value,
      onValueChange,
      extension,
      containerClassName,
      suffixClassName,
      className,
      disabled,
      ...props
    },
    ref,
  ) {
    const suffix = extension.startsWith('.') ? extension : `.${extension}`;

    return (
      <div
        className={cn(
          'flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark overflow-hidden focus-within:ring-2 focus-within:ring-mirai-500/30 focus-within:border-mirai-500 transition-colors',
          disabled && 'opacity-60',
          containerClassName,
        )}
      >
        <input
          ref={ref}
          type="text"
          value={value}
          disabled={disabled}
          onChange={(event) => onValueChange(event.target.value)}
          className={cn(
            'flex-1 min-w-0 h-10 sm:h-9 px-3 text-xs sm:text-sm bg-transparent text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:cursor-not-allowed',
            className,
          )}
          {...props}
        />
        <span
          className={cn(
            'h-10 sm:h-9 px-3 bg-slate-50 dark:bg-slate-800/80 border-l border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center shrink-0',
            suffixClassName,
          )}
        >
          {suffix}
        </span>
      </div>
    );
  },
);
