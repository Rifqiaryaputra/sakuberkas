'use client';

import { ChangeEvent, InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface ToggleProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange' | 'checked'> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

export function Toggle({
  checked,
  onCheckedChange,
  disabled,
  className,
  ...props
}: ToggleProps) {
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onCheckedChange(event.target.checked);
  }

  return (
    <label
      className={cn(
        'relative inline-flex items-center shrink-0',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        className,
      )}
    >
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={handleChange}
        disabled={disabled}
        {...props}
      />
      <span
        aria-hidden="true"
        className="relative w-9 h-5 bg-slate-200 dark:bg-slate-700 rounded-full peer-checked:bg-mirai-500 peer-focus-visible:ring-2 peer-focus-visible:ring-mirai-500/40 peer-focus-visible:ring-offset-2 dark:peer-focus-visible:ring-offset-surface-dark transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-transform after:shadow-sm peer-checked:after:translate-x-full"
      />
    </label>
  );
}
