'use client';

import {
  PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Eraser, PenLine, Trash2, Type } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import type {
  PageItem,
  PdfSource,
  SignatureKind,
  SignaturePlacement,
  SignatureScope,
} from '@/lib/pdfStudio/types';

interface SignModalProps {
  open: boolean;
  pageTitle: string;
  page?: PageItem | null;
  source?: PdfSource;
  onClose: () => void;
  onApply: (signature: SignaturePlacement, scope: SignatureScope) => void;
  onRemove: () => void;
}

const INK_COLORS = [
  { value: '#0f172a', label: 'Tinta hitam' },
  { value: '#1d4ed8', label: 'Tinta biru' },
  { value: '#dc2626', label: 'Tinta merah' },
];

export function SignModal({
  open,
  pageTitle,
  page,
  source,
  onClose,
  onApply,
  onRemove,
}: SignModalProps) {
  const { toast: showToast } = useToast();
  const [mode, setMode] = useState<SignatureKind>('draw');
  const [color, setColor] = useState(INK_COLORS[0].value);
  const [size, setSize] = useState(36);
  const [x, setX] = useState(55);
  const [y, setY] = useState(76);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [signData, setSignData] = useState<string | null>(null);
  const [signText, setSignText] = useState('');
  const [scope, setScope] = useState<SignatureScope>('selected');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [previewAspect, setPreviewAspect] = useState(3 / 4);
  const drawingRef = useRef(false);
  const dragRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);

  function handleSizeChange(nextSize: number) {
    setSize(nextSize);
    setX((previous) => Math.min(previous, Math.max(2, 98 - nextSize)));
  }

  function getCanvasPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function syncCanvasData() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSignData(canvas.toDataURL('image/png'));
  }

  function handleCanvasDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.preventDefault();
    const canvas = event.currentTarget;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;

    const point = getCanvasPoint(event);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y);
    ctx.stroke();
    setHasDrawn(true);
  }

  function handleCanvasMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    event.preventDefault();
    const canvas = event.currentTarget;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const point = getCanvasPoint(event);
    ctx.strokeStyle = color;
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
  }

  function handleCanvasUp(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }
    syncCanvasData();
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
    setSignData(null);
  }

  function handleDragStart(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const stage = stageRef.current;
    if (!stage) return;
    target.setPointerCapture(event.pointerId);
    const rect = target.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };
  }

  function handleDragMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const stageRect = stage.getBoundingClientRect();
    const left = event.clientX - stageRect.left - drag.offsetX;
    const top = event.clientY - stageRect.top - drag.offsetY;
    const maxLeft = Math.max(0, stageRect.width - drag.width);
    const maxTop = Math.max(0, stageRect.height - drag.height);
    const clampedLeft = Math.min(Math.max(0, left), maxLeft);
    const clampedTop = Math.min(Math.max(0, top), maxTop);

    setX(Math.round((clampedLeft / Math.max(1, stageRect.width)) * 100));
    setY(Math.round((clampedTop / Math.max(1, stageRect.height)) * 100));
  }

  function handleDragEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }
  }

  function handleApply() {
    if (mode === 'draw') {
      if (!hasDrawn || !signData) {
        showToast('Gambar tanda tangan terlebih dahulu di kanvas', 'error');
        return;
      }
      onApply(
        { kind: 'draw', data: signData, x, y, w: size },
        scope,
      );
      return;
    }

    const trimmed = signText.trim();
    if (!trimmed) {
      showToast('Ketik nama tanda tangan terlebih dahulu', 'error');
      return;
    }
    onApply({ kind: 'type', data: trimmed, x, y, w: size }, scope);
  }

  useEffect(() => {
    if (!open || !page || !source) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    setPreviewLoading(true);
    setPreviewError(false);

    async function renderBackgroundPage() {
      try {
        const pdfPage = await source?.pdfjsDoc.getPage((page?.sourceIndex ?? 0) + 1);
        if (!pdfPage || cancelled || !canvas) return;
        const baseRotation = pdfPage.rotate || 0;
        const landscapeSwap = page?.landscape ? 90 : 0;
        const totalRotation =
          ((baseRotation + (page?.rotation ?? 0) + landscapeSwap) % 360 + 360) % 360;
        const unit = pdfPage.getViewport({ scale: 1, rotation: totalRotation });
        const scale = 760 / Math.max(1, unit.width, unit.height);
        const viewport = pdfPage.getViewport({ scale, rotation: totalRotation });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        if (!cancelled) {
          setPreviewAspect(viewport.width / Math.max(1, viewport.height));
        }
        const task = pdfPage.render({
          canvas,
          viewport,
          background: '#ffffff',
        });
        renderTask = task as unknown as {
          cancel: () => void;
          promise: Promise<void>;
        };
        await task.promise;
        if (!cancelled) setPreviewLoading(false);
      } catch (error) {
        if (cancelled) return;
        const name =
          typeof error === 'object' && error !== null && 'name' in error
            ? String((error as { name?: unknown }).name)
            : '';
        if (name === 'RenderingCancelledException') return;
        console.error('Sign preview render error:', error);
        setPreviewError(true);
        setPreviewLoading(false);
      }
    }

    void renderBackgroundPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [open, page, page?.sourceIndex, page?.rotation, page?.landscape, source]);

  const previewText = signText.trim() || 'Tanda Tangan';

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="3xl"
      title="Tanda Tangani PDF (Sign)"
      description="Buat tanda tangan lalu seret posisinya langsung di pratinjau halaman."
    >
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        <div className="md:col-span-7 flex flex-col items-center rounded-2xl bg-slate-100/80 dark:bg-canvas-dark p-4 sm:p-5">
          <div className="w-full mb-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-bold text-slate-700 dark:text-slate-200">
              Pratinjau: {pageTitle}
            </span>
            <span className="shrink-0 text-slate-500 dark:text-slate-400">
              Seret tanda tangan untuk geser
            </span>
          </div>

          <div
            ref={stageRef}
            id="signStage"
            style={{ aspectRatio: String(previewAspect) }}
            className={cn(
              'relative w-full max-w-[300px] sm:max-w-[330px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark shadow-md overflow-hidden select-none touch-none',
              !page?.landscape && previewAspect < 1
                ? 'max-h-[440px]'
                : 'max-h-[360px]',
            )}
          >
            {source && page ? (
              <canvas
                ref={previewCanvasRef}
                aria-label={`Pratinjau halaman ${pageTitle}`}
                className={cn(
                  'block w-full h-full object-contain pointer-events-none select-none',
                  previewLoading ? 'opacity-0' : 'opacity-100',
                )}
              />
            ) : (
              <div className="pointer-events-none absolute inset-0 p-5 space-y-2.5">
                <div className="h-3 w-2/3 rounded bg-slate-200 dark:bg-slate-700" />
                <div className="h-2 w-full rounded bg-slate-100 dark:bg-slate-800" />
                <div className="h-2 w-11/12 rounded bg-slate-100 dark:bg-slate-800" />
              </div>
            )}

            {previewLoading ? (
              <span className="absolute inset-0 flex items-center justify-center text-[11px] font-medium text-slate-400">
                Memuat halaman...
              </span>
            ) : null}
            {previewError ? (
              <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-[11px] font-medium text-rose-500">
                Gagal memuat pratinjau halaman
              </span>
            ) : null}

            <div
              id="draggableSignature"
              onPointerDown={handleDragStart}
              onPointerMove={handleDragMove}
              onPointerUp={handleDragEnd}
              onPointerCancel={handleDragEnd}
              style={{ left: `${x}%`, top: `${y}%`, width: `${size}%` }}
              className="absolute touch-none cursor-grab active:cursor-grabbing rounded-lg border-2 border-dashed border-mirai-500 bg-mirai-50/50 dark:bg-mirai-500/15 px-2 py-1 flex items-center justify-center shadow-sm"
            >
              {mode === 'draw' && hasDrawn && signData ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={signData}
                  alt="Tanda tangan"
                  draggable={false}
                  className="w-full h-auto object-contain pointer-events-none select-none"
                />
              ) : mode === 'type' ? (
                <span className="w-full truncate text-center text-sm font-bold italic font-serif text-slate-900 dark:text-white pointer-events-none select-none">
                  {previewText}
                </span>
              ) : (
                <span className="w-full truncate text-center text-xs font-semibold text-slate-500 dark:text-slate-400 pointer-events-none select-none">
                  Area TTD
                </span>
              )}
            </div>
          </div>

          <div className="w-full max-w-[330px] mt-3.5 flex items-center gap-3">
            <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Ukuran
            </span>
            <input
              type="range"
              min={18}
              max={60}
              value={size}
              aria-label="Ukuran tanda tangan"
              onChange={(event) => handleSizeChange(Number(event.target.value))}
              className="flex-1 accent-mirai-500"
            />
            <span className="w-8 text-right text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {size}%
            </span>
          </div>
        </div>

        <div className="md:col-span-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-canvas-dark">
            <button
              type="button"
              onClick={() => setMode('draw')}
              className={cn(
                'h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors',
                mode === 'draw'
                  ? 'bg-white dark:bg-surface-dark text-mirai-600 dark:text-mirai-200 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <PenLine className="w-3.5 h-3.5" aria-hidden="true" />
              Gambar
            </button>
            <button
              type="button"
              onClick={() => setMode('type')}
              className={cn(
                'h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors',
                mode === 'type'
                  ? 'bg-white dark:bg-surface-dark text-mirai-600 dark:text-mirai-200 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400',
              )}
            >
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              Ketik Teks
            </button>
          </div>

          {mode === 'draw' ? (
            <div className="space-y-2">
              <div className="relative rounded-xl border border-slate-200 dark:border-slate-700 bg-white overflow-hidden">
                <canvas
                  ref={canvasRef}
                  id="signCanvas"
                  width={380}
                  height={150}
                  aria-label="Kanvas tanda tangan"
                  onPointerDown={handleCanvasDown}
                  onPointerMove={handleCanvasMove}
                  onPointerUp={handleCanvasUp}
                  onPointerCancel={handleCanvasUp}
                  className="w-full h-32 touch-none cursor-crosshair block"
                />
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[10px] font-semibold text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                >
                  <Eraser className="w-3 h-3" aria-hidden="true" />
                  Bersihkan
                </button>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Warna tinta:
                </span>
                <div className="flex items-center gap-2">
                  {INK_COLORS.map((ink) => (
                    <button
                      key={ink.value}
                      type="button"
                      title={ink.label}
                      aria-label={ink.label}
                      aria-pressed={color === ink.value}
                      onClick={() => setColor(ink.value)}
                      style={{ backgroundColor: ink.value }}
                      className={cn(
                        'h-7 w-7 rounded-full transition-all',
                        color === ink.value
                          ? 'ring-2 ring-mirai-500 ring-offset-2 dark:ring-offset-surface-dark'
                          : 'opacity-80 hover:opacity-100',
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <label
                htmlFor="sign-text-input"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
              >
                Teks tanda tangan
              </label>
              <input
                id="sign-text-input"
                type="text"
                value={signText}
                onChange={(event) => setSignText(event.target.value)}
                placeholder="Ketik nama tanda tangan..."
                className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-canvas-dark px-3 text-sm italic font-serif text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="sign-scope"
              className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
            >
              Terapkan pada
            </label>
            <Select
              id="sign-scope"
              value={scope}
              onChange={(event) => setScope(event.target.value as SignatureScope)}
            >
              <option value="selected">Halaman terpilih</option>
              <option value="last">Halaman terakhir</option>
              <option value="all">Semua halaman</option>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="destructive-subtle"
              size="md"
              onClick={onRemove}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Hapus TTD
            </Button>
            <Button type="button" size="md" onClick={handleApply}>
              Tempel TTD
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
