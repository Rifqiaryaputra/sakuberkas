'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  Grid2X2,
  ImagePlus,
  LoaderCircle,
  Pencil,
  RotateCw,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FilenameInput } from '@/components/ui/FilenameInput';
import { Modal } from '@/components/ui/Modal';
import { Toggle } from '@/components/ui/Toggle';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import {
  createRotatedSourceCanvas,
  detectPaperOnImage,
  loadImageFromSrc,
} from '@/lib/scanner/detect';
import { warpDocumentCanvas } from '@/lib/scanner/warp';
import {
  FILTER_LABELS,
  renderPageSheetPreview,
  renderProcessedPage,
} from '@/lib/scanner/render';
import { buildScanPdf } from '@/lib/scanner/pdf';
import {
  MAX_WATERMARK_OPACITY,
  MIN_WATERMARK_OPACITY,
  WATERMARK_PATTERNS,
  createDefaultWatermark,
} from '@/lib/scanner/watermark';
import {
  OUTPUT_FORMAT_META,
  OUTPUT_FORMATS,
  buildScanImageFiles,
  formatBytes,
  sanitizeFileBase,
  type OutputFormat,
} from '@/lib/scanner/export';
import type {
  OrientationMode,
  PaperSizeKey,
  ScanFilter,
  ScannedPage,
  WatermarkSettings,
} from '@/lib/scanner/types';
import { ScannerCamera } from './ScannerCamera';

const FILTERS: Array<{ value: ScanFilter; label: string }> = [
  { value: 'original', label: 'Asli' },
  { value: 'magic', label: 'Ditingkatkan' },
  { value: 'bw', label: 'H&P' },
];

const PAGE_SIZE_OPTIONS: Array<{ value: PaperSizeKey; label: string }> = [
  { value: 'fit', label: 'Sesuai Hasil Scan' },
  { value: 'a4', label: 'A4 (210 × 297 mm)' },
  { value: 'f4', label: 'F4 / Folio (215 × 330 mm)' },
  { value: 'letter', label: 'Letter (216 × 279 mm)' },
];

const ORIENTATION_OPTIONS: Array<{ value: OrientationMode; label: string }> = [
  { value: 'auto', label: 'Otomatis' },
  { value: 'portrait', label: 'Potret' },
  { value: 'landscape', label: 'Lanskap' },
];

const SELECT_CLASS =
  'w-full h-10 appearance-none rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark pl-3 pr-9 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

interface ScanOutputFile {
  filename: string;
  blob: Blob;
  pageNumber?: number;
}

interface ScanResult {
  format: OutputFormat;
  files: ScanOutputFile[];
  meta: string;
}

interface EditDraft {
  rotation: number;
  filter: ScanFilter;
  watermark: WatermarkSettings;
  applyWatermarkToAll: boolean;
}

function bulkFilterButtonClass(active: boolean): string {
  return cn(
    'min-h-[34px] px-3 rounded-full text-[11px] sm:text-xs font-semibold border whitespace-nowrap transition-colors',
    active
      ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200'
      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-700 dark:text-slate-300 hover:border-mirai-500',
  );
}

function modalFilterButtonClass(active: boolean): string {
  return cn(
    'flex-1 min-w-fit min-h-[36px] whitespace-nowrap px-2.5 py-2 rounded-xl text-xs border text-center transition-colors',
    active
      ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 font-bold'
      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-700 dark:text-slate-300 font-semibold hover:border-mirai-500',
  );
}

function viewToggleButtonClass(active: boolean): string {
  return cn(
    'inline-flex min-h-[34px] items-center gap-1 rounded-lg px-2 sm:px-2.5 text-[11px] font-semibold transition-colors',
    active
      ? 'bg-white dark:bg-surface-dark text-mirai-600 dark:text-mirai-200 shadow-sm'
      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200',
  );
}

function PageSheetCanvas({
  page,
  pageSize,
  orientation,
}: {
  page: ScannedPage;
  pageSize: PaperSizeKey;
  orientation: OrientationMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const sheet = renderPageSheetPreview(page, pageSize, orientation, 800);
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(sheet, 0, 0);
  }, [page, pageSize, orientation]);

  return (
    <canvas
      ref={canvasRef}
      className="max-w-full max-h-full w-auto h-auto object-contain shadow-md ring-1 ring-black/10 bg-white rounded-[2px] pointer-events-none"
    />
  );
}

function EditPreviewCanvas({
  page,
  rotation,
  filter,
  watermark,
  pageSize,
  orientation,
  outputFormat,
}: {
  page: ScannedPage;
  rotation: number;
  filter: ScanFilter;
  watermark: WatermarkSettings;
  pageSize: PaperSizeKey;
  orientation: OrientationMode;
  outputFormat: OutputFormat;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const pageItem = {
      croppedCanvas: page.croppedCanvas,
      rotation,
      filter,
      watermark,
    };
    const usePaperSheet = outputFormat === 'pdf' && pageSize !== 'fit';
    const rendered = usePaperSheet
      ? renderPageSheetPreview(pageItem, pageSize, orientation, 1000)
      : renderProcessedPage(pageItem, 1000);
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = rendered.width;
    canvas.height = rendered.height;
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.drawImage(rendered, 0, 0);
  }, [page, rotation, filter, watermark, pageSize, orientation, outputFormat]);

  return (
    <canvas
      ref={canvasRef}
      className="block max-w-full max-h-full w-auto h-auto object-contain rounded shadow-lg bg-white pointer-events-none"
    />
  );
}

export function ScannerWorkspace() {
  const router = useRouter();
  const { toast: showToast } = useToast();

  const [view, setView] = useState<'camera' | 'workspace'>('camera');
  const [step, setStep] = useState<'preview' | 'processing' | 'success'>('preview');
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [filter, setFilter] = useState<ScanFilter>('magic');
  const [pageSize, setPageSize] = useState<PaperSizeKey>('fit');
  const [orientation, setOrientation] = useState<OrientationMode>('auto');
  const [outputFormat, setOutputFormat] = useState<OutputFormat>('pdf');
  const [outputFilename, setOutputFilename] = useState('Dokumen_Scan');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [compactView, setCompactView] = useState(false);
  const [processingStatus, setProcessingStatus] = useState(
    'Memproses halaman secara lokal di browser Anda.',
  );
  const [result, setResult] = useState<ScanResult | null>(null);
  const [autoDownloadEnabled, setAutoDownloadEnabled] = useState(false);
  const [countdown, setCountdown] = useState(5);

  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | null>(null);

  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const workspaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const watermarkPanelRef = useRef<HTMLDivElement | null>(null);
  const resultRef = useRef(result);
  resultRef.current = result;
  const downloadTimersRef = useRef<number[]>([]);
  const editOpen = editIndex !== null && draft !== null;

  // Sembunyikan Navbar & Footer saat mode kamera penuh, kunci scroll body.
  useEffect(() => {
    if (view !== 'camera') {
      document.body.classList.remove('scanner-camera-open');
      return;
    }
    document.body.classList.add('scanner-camera-open');
    return () => {
      document.body.classList.remove('scanner-camera-open');
    };
  }, [view]);

  // Kunci scroll body & dukung tombol Escape selama modal edit terbuka.
  useEffect(() => {
    if (!editOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeEditModal();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOpen]);

  function clearPendingDownloads() {
    downloadTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    downloadTimersRef.current = [];
  }

  useEffect(() => {
    return () => clearPendingDownloads();
  }, []);

  function downloadBlobFile(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.style.display = 'none';
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      anchor.remove();
    }, 1000);
  }

  function triggerDownloadAll() {
    const current = resultRef.current;
    if (!current || current.files.length === 0) return;
    setAutoDownloadEnabled(false);
    clearPendingDownloads();
    current.files.forEach((file, index) => {
      if (index === 0) {
        downloadBlobFile(file.blob, file.filename);
        return;
      }
      const timer = window.setTimeout(() => {
        downloadBlobFile(file.blob, file.filename);
      }, index * 400);
      downloadTimersRef.current.push(timer);
    });
  }

  function triggerSingleDownload(file: ScanOutputFile) {
    setAutoDownloadEnabled(false);
    clearPendingDownloads();
    downloadBlobFile(file.blob, file.filename);
  }

  // Auto-download countdown 5 detik di halaman sukses (dapat dibatalkan).
  useEffect(() => {
    if (step !== 'success' || !result || !autoDownloadEnabled) return;
    setCountdown(5);
    let remaining = 5;
    const interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) setCountdown(remaining);
    }, 1000);
    const timeout = window.setTimeout(() => {
      setAutoDownloadEnabled(false);
      triggerDownloadAll();
    }, 5000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, result, autoDownloadEnabled]);

  function openScanner() {
    clearPendingDownloads();
    setAutoDownloadEnabled(false);
    setResult(null);
    setStep('preview');
    setEditIndex(null);
    setDraft(null);
    setView('camera');
  }

  function openWorkspace() {
    clearPendingDownloads();
    setAutoDownloadEnabled(false);
    setResult(null);
    setStep('preview');
    setEditIndex(null);
    setDraft(null);
    setView('workspace');
  }

  function handleCameraDone() {
    if (pages.length > 0) openWorkspace();
  }

  function handleCameraBack() {
    if (pages.length > 0) {
      openWorkspace();
    } else {
      router.push('/');
    }
  }

  function handleCapture(croppedCanvas: HTMLCanvasElement) {
    const newPage: ScannedPage = {
      id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      croppedCanvas,
      rotation: 0,
      filter,
    };
    setPages((previous) => [...previous, newPage]);
  }

  async function handleImportFiles(fileList: File[] | FileList) {
    const files = Array.from(fileList).filter((file) => file.type.startsWith('image/'));
    if (files.length === 0) {
      showToast('Mohon pilih file gambar (JPG, PNG, WebP).', 'error');
      return;
    }

    let autoCropped = 0;
    const nextPages: ScannedPage[] = [];

    for (const file of files) {
      try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
        const img = await loadImageFromSrc(dataUrl);
        const detectedQuad = detectPaperOnImage(img, 0);
        const baseCanvas = createRotatedSourceCanvas(img, 0, 2000);

        let croppedCanvas = baseCanvas;
        if (detectedQuad) {
          croppedCanvas = warpDocumentCanvas(baseCanvas, detectedQuad, 1800);
          autoCropped++;
        }

        nextPages.push({
          id: `pg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          croppedCanvas,
          rotation: 0,
          filter,
        });
      } catch (err) {
        console.error('Gagal memuat gambar:', err);
      }
    }

    if (nextPages.length > 0) {
      setPages((previous) => [...previous, ...nextPages]);
      openWorkspace();
      const message =
        autoCropped > 0
          ? `${nextPages.length} foto ditambahkan (${autoCropped} kertas terpotong otomatis).`
          : `${nextPages.length} foto berhasil ditambahkan.`;
      showToast(message, 'success');
    } else {
      showToast('Gagal memuat gambar yang dipilih.', 'error');
    }
  }

  function handleWorkspaceFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) void handleImportFiles(files);
  }

  function applyBulkFilter(nextFilter: ScanFilter) {
    setFilter(nextFilter);
    setPages((previous) => previous.map((page) => ({ ...page, filter: nextFilter })));
    showToast(
      `Filter "${FILTER_LABELS[nextFilter]}" diterapkan otomatis ke semua halaman.`,
      'info',
    );
  }

  function rotatePage(index: number) {
    setPages((previous) =>
      previous.map((page, i) =>
        i === index ? { ...page, rotation: (page.rotation + 90) % 360 } : page,
      ),
    );
  }

  function deletePage(index: number) {
    setPages((previous) => previous.filter((_, i) => i !== index));
  }

  function confirmDeletePage() {
    if (pendingDeleteIndex === null) return;
    deletePage(pendingDeleteIndex);
    setPendingDeleteIndex(null);
  }

  function movePage(from: number, to: number) {
    if (from === to) return;
    setPages((previous) => {
      if (
        from < 0 ||
        to < 0 ||
        from >= previous.length ||
        to >= previous.length
      ) {
        return previous;
      }
      const next = [...previous];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  function handleDragStart(event: DragEvent<HTMLDivElement>, index: number) {
    setDraggedIndex(index);
    event.dataTransfer.effectAllowed = 'move';
    try {
      event.dataTransfer.setData('text/plain', String(index));
    } catch {
      // Abaikan browser yang membatasi dataTransfer
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, index: number) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) setDragOverIndex(index);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    const related = event.relatedTarget as Node | null;
    if (related && event.currentTarget.contains(related)) return;
    setDragOverIndex(null);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>, index: number) {
    event.preventDefault();
    const raw = event.dataTransfer.getData('text/plain');
    const from = draggedIndex ?? (raw ? Number.parseInt(raw, 10) : NaN);
    if (Number.isInteger(from) && from >= 0 && from !== index) {
      movePage(from, index);
    }
    setDraggedIndex(null);
    setDragOverIndex(null);
  }

  function openEditModal(index: number) {
    const target = pages[index];
    if (!target) return;
    const watermark: WatermarkSettings = target.watermark
      ? {
          ...target.watermark,
          opacity: Math.min(
            MAX_WATERMARK_OPACITY,
            Math.max(MIN_WATERMARK_OPACITY, target.watermark.opacity),
          ),
        }
      : createDefaultWatermark();
    setEditIndex(index);
    setDraft({
      rotation: target.rotation,
      filter: target.filter,
      watermark,
      applyWatermarkToAll: false,
    });
  }

  function closeEditModal() {
    setEditIndex(null);
    setDraft(null);
  }

  function saveEdit() {
    if (editIndex === null || !draft) return;
    const watermark: WatermarkSettings = { ...draft.watermark };
    const rotation = draft.rotation;
    const filterValue = draft.filter;
    const applyToAll = watermark.enabled && draft.applyWatermarkToAll;
    setPages((previous) =>
      previous.map((page, index) => {
        const isEditedPage = index === editIndex;
        if (!isEditedPage && !applyToAll) return page;
        return {
          ...page,
          ...(isEditedPage ? { rotation, filter: filterValue } : null),
          watermark: { ...watermark },
        };
      }),
    );
    closeEditModal();
    showToast('Perubahan halaman berhasil disimpan.', 'success');
  }

  async function handleGenerateOutput() {
    if (pages.length === 0) return;
    const formatSnapshot = outputFormat;
    const formatMeta = OUTPUT_FORMAT_META[formatSnapshot];
    clearPendingDownloads();
    setAutoDownloadEnabled(false);
    setResult(null);
    setProcessingStatus('Memproses halaman secara lokal di browser Anda.');
    setStep('processing');

    try {
      let files: ScanOutputFile[];
      if (formatSnapshot === 'pdf') {
        const blob = await buildScanPdf(pages, {
          pageSize,
          orientation,
          onProgress: (message) => setProcessingStatus(message),
        });
        files = [
          { filename: `${sanitizeFileBase(outputFilename)}.pdf`, blob },
        ];
      } else {
        files = await buildScanImageFiles(
          pages,
          formatSnapshot,
          outputFilename,
          (message) => setProcessingStatus(message),
        );
      }

      const totalSize = files.reduce((total, file) => total + file.blob.size, 0);
      const sizeText = formatBytes(totalSize);
      const meta =
        formatSnapshot === 'pdf'
          ? `${pages.length} halaman • PDF • ${sizeText}`
          : files.length > 1
            ? `${pages.length} halaman • ${files.length} file ${formatMeta.label} • ${sizeText} total`
            : `1 halaman • ${formatMeta.label} • ${sizeText}`;

      setResult({ format: formatSnapshot, files, meta });
      await new Promise((resolve) => window.setTimeout(resolve, 380));
      setStep('success');
      setAutoDownloadEnabled(true);
    } catch (error) {
      console.error('Gagal membuat output scan:', error);
      showToast(
        formatSnapshot === 'pdf'
          ? 'Terjadi kesalahan saat menyusun dokumen PDF.'
          : `Terjadi kesalahan saat menyiapkan gambar ${formatMeta.label}.`,
        'error',
      );
      setStep('preview');
    }
  }

  function handlePreviewResult() {
    const current = resultRef.current;
    if (!current || current.files.length !== 1) return;
    setAutoDownloadEnabled(false);
    const url = URL.createObjectURL(current.files[0].blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function handleBackEdit() {
    clearPendingDownloads();
    setAutoDownloadEnabled(false);
    setResult(null);
    setStep('preview');
  }

  function handleScanBaru() {
    clearPendingDownloads();
    setAutoDownloadEnabled(false);
    setPages([]);
    setResult(null);
    setOutputFilename('Dokumen_Scan');
    setCompactView(false);
    setSettingsOpen(false);
    openScanner();
  }

  if (view === 'camera') {
    return (
      <ScannerCamera
        pages={pages}
        filter={filter}
        onFilterChange={setFilter}
        onCapture={handleCapture}
        onImportFiles={handleImportFiles}
        onDone={handleCameraDone}
        onBack={handleCameraBack}
      />
    );
  }

  const outputFormatMeta = OUTPUT_FORMAT_META[outputFormat];
  const hasPages = pages.length > 0;
  const isSinglePage = pages.length === 1;
  const isCompactCard = !isSinglePage && compactView;
  const uniformFilter: ScanFilter | null =
    hasPages && pages.every((page) => page.filter === pages[0].filter)
      ? pages[0].filter
      : null;
  const previewPageSize: PaperSizeKey =
    outputFormat === 'pdf' ? pageSize : 'fit';
  const previewOrientation: OrientationMode =
    outputFormat === 'pdf' ? orientation : 'auto';

  const gridClass = isSinglePage
    ? 'grid grid-cols-1 max-w-md mx-auto gap-4'
    : cn(
        'grid gap-3.5 sm:gap-4 max-w-md md:max-w-none mx-auto md:grid-cols-2 lg:grid-cols-3',
        compactView ? 'grid-cols-2' : 'grid-cols-1',
      );

  const previewHeightClass = isSinglePage
    ? 'h-[46vh] min-h-[320px] sm:h-[420px]'
    : compactView
      ? 'h-44 sm:h-60 md:h-72'
      : 'h-[42vh] min-h-[280px] sm:h-[360px] md:h-72';

  return (
    <>
      <main className="flex-1 w-full flex flex-col">
        <input
          ref={workspaceFileInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleWorkspaceFileChange}
        />

        <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-4 sm:py-6 lg:pb-6">
          <div
            className={cn(
              'w-full',
              step === 'preview' && 'lg:rounded-2xl lg:shadow-xl lg:shadow-slate-900/5',
            )}
          >
          <div
            className={cn(
              'w-full bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden flex flex-col',
              step === 'preview' && 'lg:rounded-b-none lg:border-b-0 lg:shadow-none',
            )}
          >
            {step === 'preview' ? (
              <div className="flex flex-col">
                <h1 className="sr-only">Hasil Pindaian Dokumen</h1>

                {/* Bar atas ringkas */}
                <div className="px-4 sm:px-6 py-3 border-b border-slate-200/80 dark:border-slate-800 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap">
                        {pages.length} Halaman
                      </span>

                      {pages.length > 1 ? (
                        <div
                          role="group"
                          aria-label="Tampilan halaman"
                          className="inline-flex md:hidden items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-canvas-dark/70 p-0.5"
                        >
                          <button
                            type="button"
                            title="Tampilan Besar"
                            aria-label="Tampilan Besar"
                            aria-pressed={!compactView}
                            onClick={() => setCompactView(false)}
                            className={viewToggleButtonClass(!compactView)}
                          >
                            <Square className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Besar</span>
                          </button>
                          <button
                            type="button"
                            title="Grid 2 Kolom"
                            aria-label="Grid 2 Kolom"
                            aria-pressed={compactView}
                            onClick={() => setCompactView(true)}
                            className={viewToggleButtonClass(compactView)}
                          >
                            <Grid2X2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span className="hidden sm:inline">Grid</span>
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {outputFormat === 'pdf' && hasPages ? (
                      <button
                        type="button"
                        aria-expanded={settingsOpen}
                        onClick={() => setSettingsOpen((previous) => !previous)}
                        className={cn(
                          'inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors',
                          settingsOpen
                            ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-700 dark:text-slate-300 hover:border-mirai-500',
                        )}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        Kertas
                        <ChevronDown
                          className={cn(
                            'w-3.5 h-3.5 transition-transform',
                            settingsOpen && 'rotate-180',
                          )}
                          aria-hidden="true"
                        />
                      </button>
                    ) : null}
                  </div>

                  {hasPages ? (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-0.5 px-0.5">
                      <span className="shrink-0 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        Filter:
                      </span>
                      <div
                        role="group"
                        aria-label="Filter semua halaman"
                        className="inline-flex items-center gap-1.5"
                      >
                        {FILTERS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            aria-pressed={uniformFilter === item.value}
                            onClick={() => applyBulkFilter(item.value)}
                            className={bulkFilterButtonClass(uniformFilter === item.value)}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {outputFormat === 'pdf' && settingsOpen && hasPages ? (
                    <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-canvas-dark/40 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="scan-page-size"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                        >
                          Kertas
                        </label>
                        <div className="relative">
                          <select
                            id="scan-page-size"
                            value={pageSize}
                            onChange={(event) =>
                              setPageSize(event.target.value as PaperSizeKey)
                            }
                            className={SELECT_CLASS}
                          >
                            {PAGE_SIZE_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="scan-orientation"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                        >
                          Orientasi
                        </label>
                        <div className="relative">
                          <select
                            id="scan-orientation"
                            value={orientation}
                            disabled={pageSize === 'fit'}
                            onChange={(event) =>
                              setOrientation(event.target.value as OrientationMode)
                            }
                            className={SELECT_CLASS}
                          >
                            {ORIENTATION_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                            aria-hidden="true"
                          />
                        </div>
                        {pageSize === 'fit' ? (
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                            Orientasi mengikuti hasil scan.
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Grid halaman */}
                <div className="p-4 pb-40 sm:p-6 sm:pb-44 lg:pb-6 bg-slate-100/70 dark:bg-canvas-dark/50 min-h-[320px]">
                  {pages.length === 0 ? (
                    <div className="py-12 flex flex-col items-center justify-center text-center text-slate-500 dark:text-slate-400">
                      <FileText
                        className="w-12 h-12 mb-3 text-slate-300 dark:text-slate-600"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-medium mb-4">
                        Belum ada halaman dokumen yang dipindai.
                      </p>
                      <Button type="button" size="md" onClick={openScanner}>
                        Mulai Scan Dokumen
                      </Button>
                    </div>
                  ) : (
                    <div className={gridClass}>
                      {pages.map((page, index) => (
                        <div
                          key={page.id}
                          draggable
                          onDragStart={(event) => handleDragStart(event, index)}
                          onDragEnd={() => {
                            setDraggedIndex(null);
                            setDragOverIndex(null);
                          }}
                          onDragOver={(event) => handleDragOver(event, index)}
                          onDragLeave={handleDragLeave}
                          onDrop={(event) => handleDrop(event, index)}
                          className={cn(
                            'relative group rounded-xl overflow-hidden border-2 bg-white dark:bg-surface-dark shadow-sm transition-all flex flex-col cursor-grab active:cursor-grabbing',
                            draggedIndex === index ? 'opacity-45 scale-95' : '',
                            dragOverIndex === index
                              ? 'border-mirai-500 shadow-[0_0_0_3px_rgba(91,107,240,0.25)]'
                              : 'border-slate-200/80 dark:border-slate-800 hover:border-mirai-500/60',
                          )}
                        >
                          <div
                            className={cn(
                              'relative flex justify-center items-center overflow-hidden bg-slate-200/70 dark:bg-canvas-dark cursor-pointer',
                              previewHeightClass,
                            )}
                            onClick={() => openEditModal(index)}
                          >
                            <PageSheetCanvas
                              page={page}
                              pageSize={previewPageSize}
                              orientation={previewOrientation}
                            />

                            <span className="absolute top-2 left-2 z-10 rounded-full bg-slate-900/65 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm pointer-events-none">
                              {FILTER_LABELS[page.filter] || 'Asli'}
                            </span>

                            <div
                              className={cn(
                                'absolute bottom-1.5 left-1/2 z-10 flex -translate-x-1/2 items-center rounded-xl border border-white/10 bg-slate-900/75 text-white shadow-lg backdrop-blur-sm md:bottom-2',
                                isCompactCard
                                  ? 'gap-0.5 p-0.5 md:gap-1 md:p-1'
                                  : 'gap-1 p-1',
                              )}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <button
                                type="button"
                                title="Edit halaman"
                                aria-label={`Edit halaman ${index + 1}`}
                                onClick={() => openEditModal(index)}
                                className={cn(
                                  'inline-flex items-center justify-center rounded-lg hover:bg-white/15 active:bg-white/20 transition-colors',
                                  isCompactCard
                                    ? 'h-7 w-7 min-h-[28px] min-w-[28px] md:h-9 md:w-9 md:min-h-[36px] md:min-w-[36px]'
                                    : 'h-9 w-9 min-h-[36px] min-w-[36px]',
                                )}
                              >
                                <Pencil
                                  className={cn(
                                    isCompactCard ? 'w-3.5 h-3.5 md:w-4 md:h-4' : 'w-4 h-4',
                                  )}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                title="Putar 90°"
                                aria-label={`Putar halaman ${index + 1} 90°`}
                                onClick={() => rotatePage(index)}
                                className={cn(
                                  'inline-flex items-center justify-center rounded-lg hover:bg-white/15 active:bg-white/20 transition-colors',
                                  isCompactCard
                                    ? 'h-7 w-7 min-h-[28px] min-w-[28px] md:h-9 md:w-9 md:min-h-[36px] md:min-w-[36px]'
                                    : 'h-9 w-9 min-h-[36px] min-w-[36px]',
                                )}
                              >
                                <RotateCw
                                  className={cn(
                                    isCompactCard ? 'w-3.5 h-3.5 md:w-4 md:h-4' : 'w-4 h-4',
                                  )}
                                  aria-hidden="true"
                                />
                              </button>
                              <button
                                type="button"
                                title="Hapus halaman"
                                aria-label={`Hapus halaman ${index + 1}`}
                                onClick={() => setPendingDeleteIndex(index)}
                                className={cn(
                                  'inline-flex items-center justify-center rounded-lg hover:bg-rose-500/30 hover:text-rose-200 active:bg-rose-500/40 transition-colors',
                                  isCompactCard
                                    ? 'h-7 w-7 min-h-[28px] min-w-[28px] md:h-9 md:w-9 md:min-h-[36px] md:min-w-[36px]'
                                    : 'h-9 w-9 min-h-[36px] min-w-[36px]',
                                )}
                              >
                                <Trash2
                                  className={cn(
                                    isCompactCard ? 'w-3.5 h-3.5 md:w-4 md:h-4' : 'w-4 h-4',
                                  )}
                                  aria-hidden="true"
                                />
                              </button>
                            </div>
                          </div>

                          {pages.length > 1 ? (
                            <div className="flex items-center justify-between border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-surface-dark px-1.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                              <button
                                type="button"
                                title="Geser kiri"
                                aria-label="Geser halaman ke kiri"
                                disabled={index === 0}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  movePage(index, index - 1);
                                }}
                                className="inline-flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:hover:bg-transparent transition-colors"
                              >
                                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <span>Hal {index + 1}</span>
                              <button
                                type="button"
                                title="Geser kanan"
                                aria-label="Geser halaman ke kanan"
                                disabled={index === pages.length - 1}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  movePage(index, index + 1);
                                }}
                                className="inline-flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-25 disabled:hover:bg-transparent transition-colors"
                              >
                                <ChevronRight className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : null}

            {step === 'processing' ? (
              <div className="p-12 flex flex-col items-center justify-center text-center min-h-[380px]">
                <div className="inline-flex p-4 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 rounded-full mb-6">
                  <LoaderCircle className="w-10 h-10 animate-spin" aria-hidden="true" />
                </div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
                  {outputFormat === 'pdf'
                    ? 'Menyusun Dokumen PDF...'
                    : `Menyiapkan Gambar ${OUTPUT_FORMAT_META[outputFormat].label}...`}
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-8">
                  {processingStatus}
                </p>
                <div className="w-full max-w-md bg-slate-200 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden">
                  <div className="scan-progress-bar bg-mirai-500 h-2.5 rounded-full w-full" />
                </div>
              </div>
            ) : null}

            {step === 'success' && result ? (
              <div className="p-6 sm:p-8 md:p-12 flex flex-col items-center justify-center text-center min-h-[380px] relative">
                <button
                  type="button"
                  onClick={handleBackEdit}
                  className="sm:absolute sm:top-6 sm:left-6 mb-6 sm:mb-0 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 font-semibold px-4 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center gap-2 text-sm border border-slate-200/80 dark:border-slate-700"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Kembali Edit
                </button>

                <div className="w-20 h-20 bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto mb-5">
                  <Check className="w-10 h-10" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
                  {result.format === 'pdf'
                    ? 'PDF Siap Diunduh!'
                    : `Gambar ${outputFormatMeta.label} Siap Diunduh!`}
                </h2>
                <p className="text-slate-500 dark:text-slate-400 text-sm mb-8">
                  {result.meta}
                </p>

                <div className="flex flex-wrap gap-3 justify-center items-center w-full max-w-xl mx-auto">
                  {result.files.length === 1 ? (
                    <Button
                      type="button"
                      variant="subtle"
                      size="lg"
                      onClick={handlePreviewResult}
                      className="w-full sm:w-auto"
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                      Preview Hasil
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="lg"
                    onClick={triggerDownloadAll}
                    className="w-full sm:w-auto"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    Unduh Ulang
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleScanBaru}
                    className="w-full sm:w-auto"
                  >
                    Scan Baru
                  </Button>
                </div>

                {result.files.length > 1 ? (
                  <div className="mt-7 w-full max-w-xl">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                      Unduh Satuan per Halaman
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {result.files.map((file, index) => (
                        <button
                          key={file.filename}
                          type="button"
                          title={file.filename}
                          onClick={() => triggerSingleDownload(file)}
                          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-mirai-500 hover:text-mirai-600 dark:hover:text-mirai-200 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          Hal {file.pageNumber ?? index + 1}
                        </button>
                      ))}
                    </div>
                    <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Jika browser HP menahan unduhan beruntun, ketuk tombol per halaman di
                      atas.
                    </p>
                  </div>
                ) : null}

                {autoDownloadEnabled ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-7">
                    Mengunduh otomatis dalam{' '}
                    <span className="font-bold text-mirai-600 dark:text-mirai-200">
                      {countdown}
                    </span>{' '}
                    detik...{' '}
                    <button
                      type="button"
                      onClick={() => setAutoDownloadEnabled(false)}
                      className="font-semibold text-slate-700 dark:text-slate-300 underline underline-offset-2 hover:text-mirai-600 dark:hover:text-mirai-200"
                    >
                      Batalkan
                    </button>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          {step === 'preview' ? (
            <div className="sticky bottom-0 z-30 -mx-4 sm:-mx-6 lg:static lg:mx-0">
              <div className="border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-surface-dark/95 backdrop-blur px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:rounded-b-2xl lg:border-x lg:border-b lg:px-6 lg:py-4">
                <div className="max-w-5xl mx-auto flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Format output"
                  className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-canvas-dark/70 p-0.5"
                >
                  {OUTPUT_FORMATS.map((format) => {
                    const meta = OUTPUT_FORMAT_META[format];
                    const active = outputFormat === format;
                    return (
                      <button
                        key={format}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setOutputFormat(format)}
                        className={cn(
                          'min-h-[36px] rounded-[10px] px-2.5 sm:px-3 text-xs font-bold transition-colors',
                          active
                            ? 'bg-white dark:bg-surface-dark text-mirai-600 dark:text-mirai-200 shadow-sm'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
                        )}
                      >
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                <label htmlFor="scan-output-filename" className="sr-only">
                  Nama File {outputFormatMeta.label}
                </label>
                <FilenameInput
                  id="scan-output-filename"
                  value={outputFilename}
                  onValueChange={setOutputFilename}
                  extension={outputFormatMeta.extension}
                  placeholder="Dokumen_Scan"
                  containerClassName="flex-1 min-w-0"
                  className="h-9"
                  suffixClassName="h-9 px-2.5"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openScanner}
                  aria-label="Scan lagi dengan kamera"
                  className="inline-flex min-h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark px-2.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  Scan
                </button>
                <button
                  type="button"
                  onClick={() => workspaceFileInputRef.current?.click()}
                  aria-label="Impor foto dari galeri"
                  className="inline-flex min-h-11 min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-surface-dark px-2.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  Impor
                </button>
                <button
                  type="button"
                  disabled={pages.length === 0}
                  onClick={() => void handleGenerateOutput()}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-mirai-500 hover:bg-mirai-600 px-3 text-sm font-semibold text-white shadow-sm shadow-mirai-500/20 transition-colors disabled:cursor-not-allowed disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 disabled:shadow-none"
                >
                  Simpan {outputFormatMeta.label}
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
                </div>
              </div>
            </div>
          ) : null}
          </div>
        </div>
      </main>

      {editIndex !== null && draft !== null && pages[editIndex] ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="scan-edit-title"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-sm"
          onClick={closeEditModal}
        >
          <div
            className="relative flex h-auto max-h-[88dvh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-800 dark:bg-surface-dark sm:max-w-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 px-4 py-1 sm:px-5 sm:py-2.5">
              <div className="min-w-0">
                <h2
                  id="scan-edit-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  Edit Hasil Scan
                </h2>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  Halaman {editIndex + 1} • {FILTER_LABELS[draft.filter]}
                  {draft.watermark.enabled ? ' • Watermark' : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                aria-label="Tutup modal edit"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div
              className={cn(
                'relative flex shrink-0 items-center justify-center overflow-hidden bg-slate-900 p-3 select-none transition-all duration-200 dark:bg-canvas-dark sm:p-5',
                draft.watermark.enabled
                  ? 'h-[28dvh] sm:h-[34dvh]'
                  : 'h-[40dvh] sm:h-[44dvh] sm:max-h-[460px] sm:min-h-[280px]',
              )}
            >
              <EditPreviewCanvas
                page={pages[editIndex]}
                rotation={draft.rotation}
                filter={draft.filter}
                watermark={draft.watermark}
                pageSize={pageSize}
                orientation={orientation}
                outputFormat={outputFormat}
              />
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3 sm:p-4">
                <div
                  role="group"
                  aria-label="Filter halaman"
                  className="flex items-center gap-2"
                >
                  {FILTERS.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      aria-pressed={draft.filter === item.value}
                      onClick={() =>
                        setDraft((previous) =>
                          previous ? { ...previous, filter: item.value } : previous,
                        )
                      }
                      className={modalFilterButtonClass(draft.filter === item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    className="flex-1 whitespace-nowrap"
                    onClick={() =>
                      setDraft((previous) =>
                        previous
                          ? { ...previous, rotation: (previous.rotation + 270) % 360 }
                          : previous,
                      )
                    }
                  >
                    <RotateCw className="w-4 h-4 -scale-x-100" aria-hidden="true" />
                    Kiri 90°
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    className="flex-1 whitespace-nowrap"
                    onClick={() =>
                      setDraft((previous) =>
                        previous
                          ? { ...previous, rotation: (previous.rotation + 90) % 360 }
                          : previous,
                      )
                    }
                  >
                    Kanan 90°
                    <RotateCw className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>

                <div className="flex min-h-[36px] items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-canvas-dark/40">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Tambah Watermark
                  </span>
                  <Toggle
                    aria-label="Tambah Watermark"
                    checked={draft.watermark.enabled}
                    onCheckedChange={(checked) => {
                      setDraft((previous) =>
                        previous
                          ? {
                              ...previous,
                              watermark: { ...previous.watermark, enabled: checked },
                              applyWatermarkToAll: checked
                                ? previous.applyWatermarkToAll
                                : false,
                            }
                          : previous,
                      );
                      if (checked) {
                        requestAnimationFrame(() => {
                          watermarkPanelRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                          });
                        });
                      }
                    }}
                  />
                </div>

                {draft.watermark.enabled ? (
                  <div
                    ref={watermarkPanelRef}
                    className="space-y-2.5 rounded-xl border border-mirai-500/25 bg-mirai-50/60 p-3 dark:border-mirai-500/25 dark:bg-mirai-500/5"
                  >
                    <div>
                      <label
                        htmlFor="scan-watermark-text"
                        className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                      >
                        Teks Watermark
                      </label>
                      <input
                        id="scan-watermark-text"
                        type="text"
                        value={draft.watermark.text}
                        maxLength={64}
                        placeholder="Contoh: HANYA UNTUK VERIFIKASI"
                        onChange={(event) =>
                          setDraft((previous) =>
                            previous
                              ? {
                                  ...previous,
                                  watermark: {
                                    ...previous.watermark,
                                    text: event.target.value,
                                  },
                                }
                              : previous,
                          )
                        }
                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 transition-colors placeholder:text-slate-400 focus:border-mirai-500 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 dark:border-slate-700 dark:bg-canvas-dark dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                    </div>

                    <div>
                      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Gaya / Pola
                      </p>
                      <div
                        role="group"
                        aria-label="Gaya watermark"
                        className="grid grid-cols-2 gap-2"
                      >
                        {WATERMARK_PATTERNS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            aria-pressed={draft.watermark.pattern === item.value}
                            onClick={() =>
                              setDraft((previous) =>
                                previous
                                  ? {
                                      ...previous,
                                      watermark: {
                                        ...previous.watermark,
                                        pattern: item.value,
                                      },
                                    }
                                  : previous,
                              )
                            }
                            className={modalFilterButtonClass(
                              draft.watermark.pattern === item.value,
                            )}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label
                          htmlFor="scan-watermark-opacity"
                          className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                        >
                          Transparansi
                        </label>
                        <span className="text-xs font-bold text-mirai-600 dark:text-mirai-200">
                          {Math.round(draft.watermark.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        id="scan-watermark-opacity"
                        type="range"
                        min={Math.round(MIN_WATERMARK_OPACITY * 100)}
                        max={Math.round(MAX_WATERMARK_OPACITY * 100)}
                        step={5}
                        value={Math.round(draft.watermark.opacity * 100)}
                        onChange={(event) =>
                          setDraft((previous) =>
                            previous
                              ? {
                                  ...previous,
                                  watermark: {
                                    ...previous.watermark,
                                    opacity: Number(event.target.value) / 100,
                                  },
                                }
                              : previous,
                          )
                        }
                        className="h-2 w-full cursor-pointer accent-mirai-500"
                      />
                    </div>

                    {pages.length > 1 ? (
                      <label className="flex min-h-[36px] cursor-pointer select-none items-center gap-2">
                        <input
                          type="checkbox"
                          checked={draft.applyWatermarkToAll}
                          onChange={(event) =>
                            setDraft((previous) =>
                              previous
                                ? {
                                    ...previous,
                                    applyWatermarkToAll: event.target.checked,
                                  }
                                : previous,
                            )
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-mirai-500 dark:border-slate-600"
                        />
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                          Terapkan ke semua halaman
                        </span>
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="shrink-0 border-t border-slate-200/80 bg-white px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-surface-dark sm:px-5 sm:py-3 sm:pb-3">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={closeEditModal}
                    className="shrink-0 px-5"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    onClick={saveEdit}
                    className="flex-1 whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                    Simpan Perubahan
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={pendingDeleteIndex !== null}
        onClose={() => setPendingDeleteIndex(null)}
        size="sm"
        title={
          pendingDeleteIndex !== null
            ? `Hapus Halaman ${pendingDeleteIndex + 1}?`
            : 'Hapus Halaman?'
        }
        description="Halaman ini akan dihapus dari hasil pindaian. Tindakan ini tidak dapat dibatalkan."
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
              <Trash2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="pt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Pastikan halaman yang dipilih sudah benar sebelum menghapus.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setPendingDeleteIndex(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="md"
              onClick={confirmDeletePage}
            >
              Ya, Hapus
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
