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

export type ToastType = 'info' | 'success' | 'error';

interface ToastItemData {
  id: number;
  message: string;
  type: ToastType;
}

interface ToastContextValue {
  toast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const DOT_CLASSES: Record<ToastType, string> = {
  info: 'bg-mirai-500',
  success: 'bg-emerald-400',
  error: 'bg-rose-400',
};

interface ToastItemProps {
  item: ToastItemData;
  onDismiss: (id: number) => void;
}

function ToastItem({ item, onDismiss }: ToastItemProps) {
  const [visible, setVisible] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const enterFrame = requestAnimationFrame(() => setVisible(true));
    // Auto-dismiss between 2.4s and 3.4s (NAV-7).
    const duration = 2400 + Math.floor(Math.random() * 1000);
    const leaveTimer = window.setTimeout(() => setLeaving(true), duration);
    const removeTimer = window.setTimeout(() => onDismiss(item.id), duration + 220);

    return () => {
      cancelAnimationFrame(enterFrame);
      window.clearTimeout(leaveTimer);
      window.clearTimeout(removeTimer);
    };
  }, [item.id, onDismiss]);

  return (
    <div
      role={item.type === 'error' ? 'alert' : 'status'}
      aria-live={item.type === 'error' ? 'assertive' : 'polite'}
      className={cn(
        'pointer-events-auto flex items-center gap-2.5 max-w-[calc(100vw-2.5rem)] px-4 py-3 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-medium shadow-lg transition-all duration-200',
        visible && !leaving ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0',
      )}
    >
      <span className={cn('w-2 h-2 rounded-full shrink-0', DOT_CLASSES[item.type])} />
      <span>{item.message}</span>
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
        className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-2 pointer-events-none"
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
