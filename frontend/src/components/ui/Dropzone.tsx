'use client';

import {
  ChangeEvent,
  DragEvent,
  InputHTMLAttributes,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
  useId,
  useRef,
  useState,
} from 'react';
import { UploadCloud } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DropzoneProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  className?: string;
  inputId?: string;
  inputProps?: Omit<
    InputHTMLAttributes<HTMLInputElement>,
    'type' | 'accept' | 'multiple' | 'onChange' | 'className' | 'id'
  >;
}

export function Dropzone({
  onFiles,
  accept,
  multiple = false,
  disabled = false,
  title = 'Pilih atau seret file ke sini',
  description = 'Klik area ini atau seret file dari perangkat Anda',
  icon,
  children,
  className,
  inputId,
  inputProps,
}: DropzoneProps) {
  const generatedId = useId();
  const id = inputId ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  function openPicker() {
    if (disabled) return;
    inputRef.current?.click();
  }

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    if (disabled) return;
    const target = event.target as HTMLElement;
    // Allow interactive elements inside the dropzone (e.g. "Coba pakai file sampel").
    if (target.closest('button, a, input, select, textarea, [data-dropzone-ignore]')) {
      return;
    }
    openPicker();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  }

  function emitFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    const list = Array.from(files);
    onFiles(multiple ? list : list.slice(0, 1));
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    emitFiles(event.target.files);
    // Allow selecting the same file again later.
    event.target.value = '';
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (disabled) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (disabled) return;
    emitFiles(event.dataTransfer.files);
  }

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-label={typeof title === 'string' ? title : 'Unggah file'}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn(
        'group border-2 border-dashed rounded-2xl py-7 px-5 flex flex-col items-center justify-center text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
        disabled
          ? 'opacity-60 cursor-not-allowed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark'
          : isDragging
            ? 'cursor-pointer border-mirai-500 bg-mirai-50/40 dark:bg-mirai-500/10'
            : 'cursor-pointer border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark hover:bg-mirai-50/40 dark:hover:bg-mirai-500/10 hover:border-mirai-500',
        className,
      )}
    >
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        onChange={handleInputChange}
        className="hidden"
        {...inputProps}
      />
      <div className="w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
        {icon ?? <UploadCloud className="w-6 h-6" aria-hidden="true" />}
      </div>
      <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">{title}</p>
      <p className="text-xs text-slate-500 dark:text-slate-400">{description}</p>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  );
}
