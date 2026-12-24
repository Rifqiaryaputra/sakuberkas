'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { cn } from '@/lib/utils';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

interface ToastItemData {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TOAST_STYLES: Record<
  ToastType,
  { wrap: string; iconWrap: string; path: string }
> = {
  success: {
    wrap: 'bg-white dark:bg-surface-dark border-emerald-200 dark:border-emerald-500/40 text-slate-800 dark:text-slate-100',
    iconWrap: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    path: 'M5 13l4 4L19 7',
  },
  warning: {
    wrap: 'bg-white dark:bg-surface-dark border-amber-300 dark:border-amber-500/50 text-slate-800 dark:text-slate-100',
    iconWrap: 'bg-amber-50 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400',
    path: 'M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z',
  },
  error: {
    wrap: 'bg-white dark:bg-surface-dark border-rose-200 dark:border-rose-500/40 text-slate-800 dark:text-slate-100',
    iconWrap: 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400',
    path: 'M6 18L18 6M6 6l12 12',
  },
  info: {
    wrap: 'bg-white dark:bg-surface-dark border-mirai-200 dark:border-mirai-500/40 text-slate-800 dark:text-slate-100',
    iconWrap: 'bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200',
    path: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  },
};

interface ToastItemProps {
  item: ToastItemData;
  onDismiss: (id: number) => void;
}

function ToastItem({ item, onDismiss }: ToastItemProps) {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const style = TOAST_STYLES[item.type] ?? TOAST_STYLES.info;

  useEffect(() => {
    const enterFrame = requestAnimationFrame(() => setVisible(true));
    // Errors/warnings stay visible a bit longer than confirmations.
    const duration = item.type === 'error' || item.type === 'warning' ? 4200 : 2800;
    const leaveTimer = window.setTimeout(() => setLeaving(true), duration);
    const removeTimer = window.setTimeout(() => onDismiss(item.id), duration + 220);

    return () => {
      cancelAnimationFrame(enterFrame);
      window.clearTimeout(leaveTimer);
      window.clearTimeout(removeTimer);
    };
  }, [item.id, item.type, onDismiss]);

  function dismiss() {
    setLeaving(true);
    window.setTimeout(() => onDismiss(item.id), 220);
  }

  return (
    <div
      role={item.type === 'error' || item.type === 'warning' ? 'alert' : 'status'}
      aria-live={item.type === 'error' || item.type === 'warning' ? 'assertive' : 'polite'}
      className={cn(
        'pointer-events-auto w-full flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-xl shadow-slate-900/10 dark:shadow-black/40 text-xs sm:text-sm font-medium transition-all duration-200',
        style.wrap,
        visible && !leaving ? 'translate-y-0 opacity-100' : '-translate-y-3 opacity-0',
      )}
    >
      <span
        className={cn(
          'w-7 h-7 rounded-xl flex items-center justify-center shrink-0',
          style.iconWrap,
        )}
      >
        <svg
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d={style.path} />
        </svg>
      </span>
      <span className="flex-1 leading-snug">{item.message}</span>
      <button
        type="button"
        aria-label="Tutup"
        onClick={dismiss}
        className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors"
      >
        <svg
          className="w-3.5 h-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItemData[]>([]);
  const nextIdRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    nextIdRef.current += 1;
    const id = nextIdRef.current;
    setToasts((previous) => [...previous, { id, message, type }]);
  }, []);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        id="toast-container"
        className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-md flex flex-col items-center gap-2.5 pointer-events-none"
      >
        {toasts.map((item) => (
          <ToastItem key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used inside <ToastProvider>');
  }
  return context;
}
