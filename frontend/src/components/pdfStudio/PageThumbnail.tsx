'use client';

import {
  DragEvent,
  KeyboardEvent,
  MouseEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Check, ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getDisplayPageNumber,
  getPageNumberPositionClasses,
} from '@/lib/pdfStudio/pageNumbers';
import type { OverlaySettings, PageItem, PdfSource } from '@/lib/pdfStudio/types';

interface PageThumbnailProps {
  page: PageItem;
  index: number;
  total: number;
  source: PdfSource | undefined;
  overlay: OverlaySettings;
  isDragging: boolean;
  isDragOver: boolean;
  onToggleSelect: (id: string) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, index: number) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnter: (event: DragEvent<HTMLDivElement>, index: number) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, index: number) => void;
  onDragEnd: (event: DragEvent<HTMLDivElement>) => void;
}

export function PageThumbnail({
  page,
  index,
  total,
  source,
  overlay,
  isDragging,
  isDragOver,
  onToggleSelect,
  onMove,
  onDragStart,
  onDragOver,
  onDragEnter,
  onDragLeave,
  onDrop,
  onDragEnd,
}: PageThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);
  const [renderError, setRenderError] = useState(false);
  // Intrinsic MediaBox size + built-in page rotation from the source PDF.
  const [geometry, setGeometry] = useState<{
    width: number;
    height: number;
    rotation: number;
  } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !source) {
      setRendering(false);
      return;
    }

    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;
    setRendering(true);
    setRenderError(false);

    async function renderPage() {
      try {
        const pdfPage = await source?.pdfjsDoc.getPage(page.sourceIndex + 1);
        if (!pdfPage || cancelled || !canvas) return;

        const unrotated = pdfPage.getViewport({ scale: 1, rotation: 0 });
        setGeometry({
          width: unrotated.width,
          height: unrotated.height,
          rotation: pdfPage.rotate || 0,
        });

        const totalRotation =
          ((pdfPage.rotate || 0) + page.rotation) % 360;
        const baseViewport = pdfPage.getViewport({ scale: 1, rotation: totalRotation });
        const scale = 420 / Math.max(1, baseViewport.width);
        const viewport = pdfPage.getViewport({ scale, rotation: totalRotation });

        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));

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

        if (!cancelled) setRendering(false);
      } catch (error) {
        if (cancelled) return;
        const name =
          typeof error === 'object' && error !== null && 'name' in error
            ? String((error as { name?: unknown }).name)
            : '';
        if (name === 'RenderingCancelledException') return;
        console.error('PDF thumbnail render error:', error);
        setRenderError(true);
        setRendering(false);
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [source, page.sourceIndex, page.rotation]);

  const pageNo = index + 1;
  const displayNumber = getDisplayPageNumber(pageNo, total, overlay);

  // Paper surface shown in the preview mirrors the exported page: landscape
  // swaps portrait paper, then rotation (built-in + user) rotates it.
  let surfaceWidth = page.landscape ? 842 : 595.28;
  let surfaceHeight = page.landscape ? 595.28 : 841.89;
  if (geometry) {
    let paperWidth = geometry.width;
    let paperHeight = geometry.height;
    if (page.landscape && paperHeight > paperWidth) {
      [paperWidth, paperHeight] = [paperHeight, paperWidth];
    }
    const totalRotation =
      (((geometry.rotation + page.rotation) % 360) + 360) % 360;
    const swap = totalRotation % 180 === 90;
    surfaceWidth = swap ? paperHeight : paperWidth;
    surfaceHeight = swap ? paperWidth : paperHeight;
  }
  const surfaceAspect = surfaceWidth / surfaceHeight;
  const surfaceLandscape = surfaceWidth >= surfaceHeight;
  const outerAspect = surfaceLandscape ? 4 / 3 : 3 / 4;
  const fitWidth = surfaceAspect >= outerAspect;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggleSelect(page.id);
    }
  }

  function stop(event: MouseEvent | DragEvent) {
    event.stopPropagation();
  }

  return (
    <div
      draggable
      role="checkbox"
      aria-checked={page.selected}
      aria-label={`Halaman ${pageNo}: ${page.title}`}
      tabIndex={0}
      onClick={() => onToggleSelect(page.id)}
      onKeyDown={handleKeyDown}
      onDragStart={(event) => onDragStart(event, index)}
      onDragOver={onDragOver}
      onDragEnter={(event) => onDragEnter(event, index)}
      onDragLeave={onDragLeave}
      onDrop={(event) => onDrop(event, index)}
      onDragEnd={onDragEnd}
      className={cn(
        'page-card group relative rounded-xl border-2 p-0 overflow-hidden bg-white dark:bg-surface-dark cursor-grab active:cursor-grabbing transition-all select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
        page.selected
          ? 'border-mirai-500 shadow-sm shadow-mirai-500/20'
          : 'border-slate-200/80 dark:border-slate-800 hover:border-mirai-200 dark:hover:border-mirai-500/40',
        isDragging && 'opacity-40 scale-95',
        isDragOver && 'ring-2 ring-mirai-500 ring-offset-2 dark:ring-offset-canvas-dark',
      )}
    >
      <div
        className={cn(
          'relative rounded-t-[10px] bg-slate-100/70 dark:bg-canvas-dark/60 flex items-center justify-center p-0 overflow-hidden',
          surfaceLandscape ? 'aspect-[4/3]' : 'aspect-[3/4]',
        )}
      >
        <div
          className={cn(
            'relative rounded-md bg-white dark:bg-surface-dark border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden flex items-center justify-center transition-all duration-200 max-w-full max-h-full',
            fitWidth ? 'w-full h-auto' : 'h-full w-auto',
          )}
          style={{ aspectRatio: String(surfaceAspect) }}
        >
          <canvas
            ref={canvasRef}
            aria-label={`Pratinjau halaman ${pageNo}`}
            className={cn(
              'block max-w-full max-h-full w-auto h-auto object-contain select-none pointer-events-none transition-opacity duration-150',
              rendering ? 'opacity-0' : 'opacity-100',
            )}
          />

          {rendering ? (
            <span className="absolute inset-0 flex items-center justify-center text-slate-400">
              <LoaderCircle className="w-5 h-5 animate-spin" aria-hidden="true" />
            </span>
          ) : null}

          {renderError ? (
            <span className="absolute inset-0 flex items-center justify-center px-2 text-center text-[10px] font-medium text-rose-500">
              Gagal memuat halaman
            </span>
          ) : null}

          {page.crop ? (
            <div
              className="pointer-events-none absolute border border-dashed border-mirai-500 bg-mirai-500/5"
              style={{
                top: `${page.crop.top}%`,
                bottom: `${page.crop.bottom}%`,
                left: `${page.crop.left}%`,
                right: `${page.crop.right}%`,
              }}
              aria-hidden="true"
            />
          ) : null}

          {overlay.watermarkOn ? (
            <div
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
              aria-hidden="true"
            >
              <span className="max-w-[90%] -rotate-45 truncate text-[10px] sm:text-[11px] font-extrabold tracking-widest uppercase text-mirai-500/35 dark:text-mirai-200/35">
                {overlay.watermarkText.trim() || 'WATERMARK'}
              </span>
            </div>
          ) : null}

          {page.signature ? (
            page.signature.kind === 'draw' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={page.signature.data}
                alt="Tanda tangan"
                className="pointer-events-none absolute object-contain"
                style={{
                  left: `${page.signature.x}%`,
                  top: `${page.signature.y}%`,
                  width: `${page.signature.w}%`,
                }}
              />
            ) : (
              <span
                className="pointer-events-none absolute truncate rounded bg-white/75 dark:bg-surface-dark/75 px-1 text-[9px] font-bold italic font-serif text-slate-800 dark:text-slate-100"
                style={{
                  left: `${page.signature.x}%`,
                  top: `${page.signature.y}%`,
                  maxWidth: `${page.signature.w}%`,
                }}
              >
                {page.signature.data}
              </span>
            )
          ) : null}

          {displayNumber ? (
            <span
              className={cn(
                'pointer-events-none absolute rounded bg-slate-900/80 dark:bg-white/90 px-1.5 py-0.5 text-[9px] font-bold text-white dark:text-slate-900',
                getPageNumberPositionClasses(
                  overlay.pageNumPos,
                  overlay.pageNumMargin,
                ),
              )}
            >
              {displayNumber}
            </span>
          ) : null}
        </div>
      </div>

      <div className="px-2 pt-2 pb-2 flex items-center justify-between gap-1.5">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-bold text-slate-700 dark:text-slate-200">
            Hal {pageNo}
            {page.landscape ? ' (L)' : ''}
            {page.crop ? ' • Crop' : ''}
            {page.signature ? ' • TTD' : ''}
          </p>
          <p className="truncate text-[10px] text-slate-400 dark:text-slate-500">
            {page.title}
          </p>
        </div>
        <div
          className="flex shrink-0 items-center gap-1"
          onClick={stop}
          onMouseDown={stop}
          onDragStart={stop}
        >
          <button
            type="button"
            draggable={false}
            onClick={(event) => {
              event.stopPropagation();
              onMove(index, -1);
            }}
            disabled={index === 0}
            title="Geser ke kiri"
            aria-label={`Geser halaman ${pageNo} ke kiri`}
            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-canvas-dark text-slate-600 dark:text-slate-300 transition-colors hover:bg-mirai-50 dark:hover:bg-mirai-500/15 hover:text-mirai-600 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            draggable={false}
            onClick={(event) => {
              event.stopPropagation();
              onMove(index, 1);
            }}
            disabled={index === total - 1}
            title="Geser ke kanan"
            aria-label={`Geser halaman ${pageNo} ke kanan`}
            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-canvas-dark text-slate-600 dark:text-slate-300 transition-colors hover:bg-mirai-50 dark:hover:bg-mirai-500/15 hover:text-mirai-600 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {page.selected ? (
        <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-mirai-500 text-white shadow">
          <Check className="w-3 h-3" aria-hidden="true" />
        </span>
      ) : null}
    </div>
  );
}
