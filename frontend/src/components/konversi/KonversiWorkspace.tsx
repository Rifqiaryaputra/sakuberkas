'use client';

import {
  ChangeEvent,
  DragEvent,
  MouseEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  Presentation,
  Trash2,
  TriangleAlert,
  UploadCloud,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { FilenameInput } from '@/components/ui/FilenameInput';
import { Toggle } from '@/components/ui/Toggle';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import {
  ApiError,
  ApiTimeoutError,
  compressFile,
  convertFile,
  describeApiError,
  downloadJobFile,
  type JobStatusResponse,
  waitForJob,
} from '@/lib/api';
import {
  ACCEPT_ATTRIBUTE,
  SOURCE_FORMATS,
  SOURCE_LABEL,
  TARGET_FORMATS,
  TARGET_LABEL,
  baseNameOf,
  extensionOf,
  formatFromFilename,
  planConversion,
  targetsForSource,
  type FormatId,
} from '@/lib/conversion/formats';
import {
  ClientConversionError,
  imagesToPdf,
  pdfToImage,
  pdfToMarkdown,
} from '@/lib/conversion/converters';

const MAX_FILE_BYTES = 50 * 1024 * 1024;

type CompressLevel = 'ringan' | 'sedang' | 'maksimal';

const COMPRESS_RATIOS: Record<CompressLevel, number> = {
  ringan: 0.8,
  sedang: 0.6,
  maksimal: 0.35,
};

const COMPRESS_SAVED_PCT: Record<CompressLevel, number> = {
  ringan: 20,
  sedang: 40,
  maksimal: 65,
};

const API_COMPRESS_LEVEL: Record<CompressLevel, 'light' | 'medium' | 'maximum'> = {
  ringan: 'light',
  sedang: 'medium',
  maksimal: 'maximum',
};

/**
 * PDF -> Office caveats. PPTX is not supported by the backend yet, so its
 * option stays disabled, but the copy is ready once that engine lands.
 */
const PDF_TO_OFFICE_NOTES: Partial<Record<FormatId, string>> = {
  docx: 'Catatan: Konversi PDF ke Word paling optimal untuk dokumen berbasis teks. Tabel kompleks, kolom ganda, bagan/vektor, atau PDF hasil scan berpotensi bergeser dan perlu dirapikan manual.',
  xlsx: 'Catatan: Konversi PDF ke Excel cocok untuk tabel sederhana. Sel yang di-merge, header bertingkat, atau PDF scan bisa terpecah ke beberapa baris/kolom dan perlu dicek ulang.',
  pptx: 'Catatan: Konversi PDF ke PowerPoint belum maksimal untuk mempertahankan elemen slide yang bisa diedit. Tata letak, animasi, dan teks di atas gambar berpotensi berubah atau menjadi gambar statis.',
};

type OutputState = 'idle' | 'loading' | 'done';

interface ConversionOutput {
  blob: Blob;
  filename: string;
  engine: 'client' | 'api';
  summary: string;
  pageCount?: number;
  /** Backend job id when the conversion ran via the API. */
  jobId?: string;
  /** Backend output name when available. */
  jobOutputName?: string;
}

function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
}

/** Backend compression (Ghostscript/Pillow media) only handles PDF and Office files. */
function isCompressibleOutput(format: FormatId): boolean {
  return format === 'pdf' || format === 'docx' || format === 'xlsx' || format === 'pptx';
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

interface FormatVisual {
  badge: string;
  iconBox: string;
  activeBorder: string;
  icon: LucideIcon;
}

const FORMAT_VISUALS: Record<
  'pdf' | 'docx' | 'xlsx' | 'pptx' | 'image' | 'md' | 'auto',
  FormatVisual
> = {
  pdf: {
    badge: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
    iconBox: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
    activeBorder: 'border-rose-300/90 dark:border-rose-400/60',
    icon: FileText,
  },
  docx: {
    badge: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
    iconBox: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
    activeBorder: 'border-indigo-300/90 dark:border-indigo-400/60',
    icon: FileText,
  },
  xlsx: {
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    iconBox: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
    activeBorder: 'border-emerald-300/90 dark:border-emerald-400/60',
    icon: FileSpreadsheet,
  },
  pptx: {
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
    iconBox: 'bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
    activeBorder: 'border-amber-300/90 dark:border-amber-400/60',
    icon: Presentation,
  },
  image: {
    badge: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
    iconBox: 'bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300',
    activeBorder: 'border-sky-300/90 dark:border-sky-400/60',
    icon: ImageIcon,
  },
  md: {
    badge: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
    iconBox: 'bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300',
    activeBorder: 'border-violet-300/90 dark:border-violet-400/60',
    icon: FileText,
  },
  auto: {
    badge: 'bg-mirai-100 text-mirai-700 dark:bg-mirai-500/15 dark:text-mirai-200',
    iconBox: 'bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200',
    activeBorder: 'border-mirai-300 dark:border-mirai-500/60',
    icon: FileText,
  },
};

function visualFor(format: FormatId): FormatVisual {
  if (format === 'pdf') return FORMAT_VISUALS.pdf;
  if (format === 'docx' || format === 'doc') return FORMAT_VISUALS.docx;
  if (format === 'xlsx' || format === 'xls') return FORMAT_VISUALS.xlsx;
  if (format === 'pptx' || format === 'ppt') return FORMAT_VISUALS.pptx;
  if (format === 'jpg' || format === 'jpeg' || format === 'png' || format === 'webp') {
    return FORMAT_VISUALS.image;
  }
  if (format === 'md') return FORMAT_VISUALS.md;
  return FORMAT_VISUALS.auto;
}

function tileExtension(format: FormatId): string {
  return format.toUpperCase();
}

const FORMAT_NAMES: Partial<Record<FormatId, string>> = {
  auto: 'Deteksi Otomatis',
  pdf: 'PDF',
  docx: 'Word',
  doc: 'Word 97',
  xlsx: 'Excel',
  xls: 'Excel 97',
  pptx: 'PowerPoint',
  ppt: 'PowerPoint 97',
  jpg: 'Gambar JPG',
  png: 'Gambar PNG',
  webp: 'Gambar WebP',
  md: 'Markdown',
};

function tileName(format: FormatId): string {
  return FORMAT_NAMES[format] ?? format.toUpperCase();
}

export function KonversiWorkspace() {
  const { toast: showToast } = useToast();

  const [fromFormat, setFromFormat] = useState<FormatId>('pdf');
  const [toFormat, setToFormat] = useState<FormatId>('docx');
  const [file, setFile] = useState<File | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<FormatId | null>(null);
  const [outputState, setOutputState] = useState<OutputState>('idle');
  const [progress, setProgress] = useState(0);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [output, setOutput] = useState<ConversionOutput | null>(null);
  const [outputName, setOutputName] = useState('');
  const [compressEnabled, setCompressEnabled] = useState(false);
  const [compressLevel, setCompressLevel] = useState<CompressLevel>('sedang');
  const [isDragging, setIsDragging] = useState(false);
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [fromOpen, setFromOpen] = useState(false);
  const [toOpen, setToOpen] = useState(false);
  const [swapTurns, setSwapTurns] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const fromSelectorRef = useRef<HTMLDivElement>(null);
  const toSelectorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!fromOpen && !toOpen) return;

    function handleDocumentMouseDown(event: globalThis.MouseEvent) {
      const target = event.target as Node;
      if (fromOpen && !fromSelectorRef.current?.contains(target)) setFromOpen(false);
      if (toOpen && !toSelectorRef.current?.contains(target)) setToOpen(false);
    }

    function handleDocumentKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setFromOpen(false);
        setToOpen(false);
      }
    }

    document.addEventListener('mousedown', handleDocumentMouseDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [fromOpen, toOpen]);

  // Source format that should be used for the conversion.
  const effectiveSource: FormatId = useMemo(() => {
    if (fromFormat !== 'auto') return fromFormat;
    return detectedFormat ?? 'auto';
  }, [fromFormat, detectedFormat]);

  const plan = useMemo(
    () => (effectiveSource === 'auto' ? null : planConversion(effectiveSource, toFormat)),
    [effectiveSource, toFormat],
  );

  const isSameFormat = effectiveSource !== 'auto' && effectiveSource === toFormat;
  const supportedTargets = useMemo(() => {
    if (effectiveSource === 'auto') return TARGET_FORMATS;
    return targetsForSource(effectiveSource);
  }, [effectiveSource]);
  const targetSupported = plan !== null;
  const canConvert = file !== null && !isSameFormat && targetSupported && outputState !== 'loading';

  function resetOutput() {
    abortRef.current?.abort();
    abortRef.current = null;
    setOutputState('idle');
    setProgress(0);
    setLoadingMessage('');
    setOutput(null);
    setQueueNote(null);
    setCompressEnabled(false);
  }

  function applyFile(nextFile: File | null) {
    resetOutput();
    if (!nextFile) {
      setFile(null);
      setDetectedFormat(null);
      return;
    }
    const rawExt = extensionOf(nextFile.name).toLowerCase();
    if (nextFile.size > MAX_FILE_BYTES) {
      showToast('Ukuran file melebihi batas maksimal 50 MB.', 'warning');
      return;
    }
    const format = formatFromFilename(nextFile.name);
    if (!format) {
      showToast(
        `Format .${rawExt || '?'} belum didukung. Gunakan PDF, Office, JPG, atau PNG.`,
        'error',
      );
      return;
    }
    setFile(nextFile);
    setDetectedFormat(format);
    // Auto-detect: set DARI to the file's format when it is selectable.
    if (format !== 'md' && (SOURCE_FORMATS as string[]).includes(format)) {
      setFromFormat(format);
    }
    // Keep KE valid: if the current target equals the source, pick another.
    if (format === toFormat) {
      const alternatives = targetsForSource(format);
      const fallback = alternatives[0] ?? 'pdf';
      setToFormat(fallback);
    }
  }

  function handleFiles(files: File[]) {
    const next = files[0];
    if (next) applyFile(next);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (files.length > 0) handleFiles(files);
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const files = event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) handleFiles(files);
  }

  function handleDropzoneClick(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, a')) return;
    fileInputRef.current?.click();
  }

  function handleSwap() {
    setSwapTurns((turns) => turns + 1);
    if (fromFormat === 'auto') {
      // Swap uses the detected format when DARI is "Deteksi Otomatis".
      const effective = detectedFormat ?? 'pdf';
      setFromFormat(toFormat);
      setToFormat(effective);
    } else {
      const previousFrom = fromFormat;
      const previousTo = toFormat;
      setFromFormat(previousTo);
      setToFormat(previousFrom);
    }
    resetOutput();
  }

  function handleFromChange(value: FormatId) {
    setFromFormat(value);
    resetOutput();
  }

  function handleToChange(value: FormatId) {
    setToFormat(value);
    resetOutput();
  }

  async function runClientConversion(): Promise<ConversionOutput> {
    if (!file) throw new ClientConversionError('File belum dipilih.');
    setLoadingMessage('Memproses di browser Anda (0%)');

    const onProgress = (percent: number, stage: string) => {
      setProgress(Math.min(100, Math.round(percent)));
      setLoadingMessage(`${stage} (${Math.min(100, Math.round(percent))}%)`);
    };

    if (effectiveSource === toFormat && toFormat === 'pdf') {
      // Not reachable because same-format is blocked; guard anyway.
      throw new ClientConversionError('Format asal dan tujuan tidak boleh sama.');
    }

    if (toFormat === 'pdf') {
      const result = await imagesToPdf([file], onProgress);
      return {
        blob: result.blob,
        filename: result.filename,
        engine: 'client',
        summary: result.summary,
        pageCount: result.pageCount,
      };
    }
    if (toFormat === 'jpg' || toFormat === 'png') {
      const result = await pdfToImage(file, toFormat, onProgress);
      return {
        blob: result.blob,
        filename: result.filename,
        engine: 'client',
        summary: result.summary,
        pageCount: result.pageCount,
      };
    }
    if (toFormat === 'md') {
      const result = await pdfToMarkdown(file, onProgress);
      return {
        blob: result.blob,
        filename: result.filename,
        engine: 'client',
        summary: result.summary,
        pageCount: result.pageCount,
      };
    }
    throw new ClientConversionError('Konversi ini tidak tersedia di browser.');
  }

  async function runApiConversion(apiTarget: string): Promise<ConversionOutput> {
    if (!file) throw new ClientConversionError('File belum dipilih.');
    const controller = new AbortController();
    abortRef.current = controller;
    setLoadingMessage('Mengunggah file ke server (0%)');
    setProgress(5);

    const accepted = await convertFile({
      file,
      target: apiTarget,
      signal: controller.signal,
    });

    if (accepted.queue.waiting > 0 || accepted.queue.active_jobs >= accepted.queue.max_jobs) {
      setQueueNote(
        `Server sedang sibuk — antrean: ${accepted.queue.waiting} menunggu, ${accepted.queue.active_jobs}/${accepted.queue.max_jobs} diproses.`,
      );
      setLoadingMessage('Menunggu antrean di server...');
    } else {
      setQueueNote(null);
      setLoadingMessage('Memproses di server...');
    }
    setProgress(30);

    const finalStatus: JobStatusResponse = await waitForJob(accepted.jobId, {
      intervalMs: 1000,
      timeoutMs: 5 * 60 * 1000,
      signal: controller.signal,
      onUpdate: (status) => {
        if (status.status === 'queued') {
          setLoadingMessage('Menunggu antrean di server...');
          setProgress(30);
        } else if (status.status === 'processing') {
          setLoadingMessage('Memproses di server...');
          setProgress(60);
          setQueueNote(null);
        }
      },
    });

    if (finalStatus.status === 'failed') {
      throw new ApiError(
        finalStatus.error || 'Konversi gagal diproses di server.',
        422,
      );
    }

    setLoadingMessage('Mengunduh hasil dari server...');
    setProgress(90);
    const blob = await downloadJobFile(accepted.jobId, controller.signal);
    setProgress(100);
    return {
      blob,
      filename: finalStatus.output_name || `${baseNameOf(file.name)}.${apiTarget}`,
      engine: 'api',
      summary: `${formatSize(blob.size)} • ${apiTarget.toUpperCase()}`,
      jobId: accepted.jobId,
      jobOutputName: finalStatus.output_name ?? undefined,
    };
  }

  async function handleConvert() {
    if (!file) {
      showToast('Pilih file terlebih dahulu.', 'error');
      return;
    }
    if (isSameFormat) {
      showToast('Format asal dan tujuan tidak boleh sama.', 'error');
      return;
    }
    const currentPlan = plan;
    if (!currentPlan) {
      showToast(
        `Konversi ${effectiveSource.toUpperCase()} ke ${toFormat.toUpperCase()} belum didukung.`,
        'error',
      );
      return;
    }
    if (outputState === 'loading') return;

    setOutput(null);
    setQueueNote(null);
    setProgress(0);
    setOutputState('loading');

    try {
      const result =
        currentPlan.engine === 'client'
          ? await runClientConversion()
          : await runApiConversion(currentPlan.apiTarget ?? toFormat);

      setOutput(result);
      setOutputName(baseNameOf(result.filename));
      setProgress(100);
      setOutputState('done');
    } catch (error) {
      console.error('Conversion error:', error);
      setOutputState('idle');
      setProgress(0);
      if (error instanceof ClientConversionError) {
        showToast(error.message, 'error');
      } else if (error instanceof ApiTimeoutError) {
        showToast(error.message, 'info');
      } else {
        showToast(describeApiError(error), 'error');
      }
    } finally {
      abortRef.current = null;
    }
  }

  async function handleDownload() {
    if (!output || isDownloading) return;
    const base = (outputName.trim() || baseNameOf(output.filename)).replace(/\.[^/.]+$/, '');
    const finalName = `${base}.${toFormat}`;

    setIsDownloading(true);
    try {
      if (compressEnabled && isCompressibleOutput(toFormat)) {
        // Heavy compression runs on the backend (Ghostscript for PDF, Pillow
        // for media/ inside Office files). Other outputs download as-is.
        const toCompress = new File([output.blob], finalName, {
          type: output.blob.type || 'application/octet-stream',
        });
        const accepted = await compressFile({
          file: toCompress,
          level: API_COMPRESS_LEVEL[compressLevel],
        });
        if (accepted.queue.waiting > 0 || accepted.queue.active_jobs >= accepted.queue.max_jobs) {
          showToast(
            `Server sibuk — antrean: ${accepted.queue.waiting} menunggu, ${accepted.queue.active_jobs}/${accepted.queue.max_jobs} diproses.`,
            'info',
          );
        }
        const status = await waitForJob(accepted.jobId, { intervalMs: 1000 });
        if (status.status === 'failed') {
          throw new ApiError(status.error || 'Kompresi gagal diproses di server.', 422);
        }
        const compressedBlob = await downloadJobFile(accepted.jobId);
        triggerBlobDownload(compressedBlob, finalName);
        showToast(
          `Mengunduh ${finalName} (kompresi ${compressLevel}, ${formatSize(compressedBlob.size)}).`,
          'success',
        );
      } else {
        triggerBlobDownload(output.blob, finalName);
        showToast(`Mengunduh ${finalName}.`, 'success');
      }
    } catch (error) {
      if (error instanceof ApiTimeoutError) {
        showToast(error.message, 'info');
      } else {
        showToast(describeApiError(error), 'error');
      }
    } finally {
      setIsDownloading(false);
    }
  }

  const compressibleOutput = isCompressibleOutput(toFormat);
  const compressEstimate = (output?.blob.size ?? file?.size ?? 0) * COMPRESS_RATIOS[compressLevel];
  const isOfficeTarget = toFormat === 'docx' || toFormat === 'xlsx' || toFormat === 'pptx';
  const showOfficeNote = compressEnabled && isOfficeTarget;
  const pdfOfficeNote =
    effectiveSource === 'pdf' ? (PDF_TO_OFFICE_NOTES[toFormat] ?? null) : null;
  const fromVisual = visualFor(fromFormat);
  const toVisual = visualFor(toFormat);
  const fileVisual = visualFor(detectedFormat ?? fromFormat);
  const FromIcon = fromVisual.icon;
  const ToIcon = toVisual.icon;

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-12">
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2.5">
          Konversi{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Dokumen
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Ubah format file PDF, Word, Excel, PowerPoint, hingga Gambar secara bebas. Cepat, rapi,
          dan langsung siap unduh.
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-[0_4px_24px_rgba(15,23,42,0.04)] overflow-visible">
        {/* Bagian atas: panggung format visual */}
        <div className="stage-grid relative rounded-t-3xl px-4 sm:px-8 py-5 sm:py-7 border-b border-slate-100 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#11141c] overflow-visible">
          <div className="pointer-events-none absolute inset-0 rounded-t-3xl overflow-hidden" aria-hidden="true">
            <div className="orbit-ring absolute left-1/2 top-1/2 h-[260px] w-[260px] rounded-full border border-mirai-200/60 dark:border-mirai-500/20 sm:h-[340px] sm:w-[340px]" />
            <div className="orbit-ring absolute left-1/2 top-1/2 h-[380px] w-[380px] rounded-full border border-mirai-200/40 dark:border-mirai-500/10 sm:h-[500px] sm:w-[500px]" />
          </div>

          <div className="relative z-20 max-w-xl mx-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-4 md:gap-6">
            {/* Kartu kiri: DARI */}
            <div ref={fromSelectorRef} className="relative z-30 min-w-0">
              <span className="mb-2 block text-center text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                DARI
              </span>
              <button
                id="select-from"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={fromOpen}
                onClick={() => {
                  setFromOpen((open) => !open);
                  setToOpen(false);
                }}
                className={cn(
                  'format-tile relative mx-auto flex min-h-[116px] w-full max-w-[168px] flex-col items-center justify-center rounded-2xl border bg-white p-3 pb-7 dark:bg-[#1c212e] sm:aspect-square sm:p-5',
                  fromOpen
                    ? 'border-mirai-300 shadow-md dark:border-mirai-500/60'
                    : 'border-slate-200 dark:border-slate-700',
                )}
              >
                <span
                  className={cn(
                    'mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:h-11 sm:w-11',
                    fromVisual.iconBox,
                  )}
                >
                  <FromIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {tileExtension(fromFormat)}
                </span>
                <span className="hidden sm:block mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 text-center leading-tight">
                  {tileName(fromFormat)}
                </span>
                <ChevronDown
                  className={cn(
                    'absolute bottom-2 right-2 h-4 w-4 text-slate-400 dark:text-slate-500 transition-transform',
                    fromOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>

              {fromOpen ? (
                <div className="absolute left-0 top-full z-50 mt-2 w-48 max-w-[calc(100vw-2rem)] sm:left-1/2 sm:w-52 sm:-translate-x-1/2">
                  <div
                    role="listbox"
                    aria-label="Pilih format asal"
                    className="popover-open max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#1c212e]"
                  >
                    {SOURCE_FORMATS.map((option) => {
                      const visual = visualFor(option);
                      const Icon = visual.icon;
                      const active = fromFormat === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            handleFromChange(option);
                            setFromOpen(false);
                          }}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors',
                            active
                              ? 'bg-mirai-50 text-mirai-700 dark:bg-mirai-500/15 dark:text-mirai-200'
                              : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                              visual.iconBox,
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {SOURCE_LABEL[option] ?? option}
                          </span>
                          {active ? (
                            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Tombol tukar */}
            <div className="relative flex items-center justify-center">
              <span
                className="pointer-events-none absolute left-1/2 top-1/2 hidden h-px w-[calc(100%+3rem)] -translate-x-1/2 -translate-y-1/2 bg-slate-200 dark:bg-slate-700 sm:block"
                aria-hidden="true"
              />
              <button
                id="btn-swap"
                type="button"
                title="Tukar format"
                aria-label="Tukar format"
                onClick={handleSwap}
                className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition-all hover:border-mirai-200 hover:bg-mirai-50 hover:text-mirai-600 active:scale-95 dark:border-slate-700 dark:bg-[#1c212e] dark:text-slate-400 dark:hover:border-mirai-500/40 dark:hover:bg-mirai-500/15 dark:hover:text-mirai-200 sm:h-12 sm:w-12"
              >
                <ArrowLeftRight
                  className="h-4 w-4 transition-transform duration-300 sm:h-5 sm:w-5"
                  style={{ transform: `rotate(${swapTurns * 180}deg)` }}
                  aria-hidden="true"
                />
              </button>
            </div>

            {/* Kartu kanan: KE */}
            <div ref={toSelectorRef} className="relative z-30 min-w-0">
              <span className="mb-2 block text-center text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                KE
              </span>
              <button
                id="select-to"
                type="button"
                aria-haspopup="listbox"
                aria-expanded={toOpen}
                onClick={() => {
                  setToOpen((open) => !open);
                  setFromOpen(false);
                }}
                className={cn(
                  'format-tile relative mx-auto flex min-h-[116px] w-full max-w-[168px] flex-col items-center justify-center rounded-2xl border-2 bg-white p-3 pb-7 dark:bg-[#1c212e] sm:aspect-square sm:p-5',
                  toVisual.activeBorder,
                  toOpen && 'shadow-md',
                )}
              >
                <span
                  className={cn(
                    'mb-2 flex h-9 w-9 items-center justify-center rounded-xl sm:h-11 sm:w-11',
                    toVisual.iconBox,
                  )}
                >
                  <ToIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {tileExtension(toFormat)}
                </span>
                <span className="hidden sm:block mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 text-center leading-tight">
                  {tileName(toFormat)}
                </span>
                <ChevronDown
                  className={cn(
                    'absolute bottom-2 right-2 h-4 w-4 text-slate-400 dark:text-slate-500 transition-transform',
                    toOpen && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </button>

              {toOpen ? (
                <div className="absolute right-0 top-full z-50 mt-2 w-48 max-w-[calc(100vw-2rem)] sm:right-auto sm:left-1/2 sm:w-52 sm:-translate-x-1/2">
                  <div
                    role="listbox"
                    aria-label="Pilih format tujuan"
                    className="popover-open max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#1c212e]"
                  >
                    {TARGET_FORMATS.map((option) => {
                      const visual = visualFor(option);
                      const Icon = visual.icon;
                      const active = toFormat === option;
                      const disabled = !isSameFormat && !supportedTargets.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          role="option"
                          aria-selected={active}
                          disabled={disabled}
                          onClick={() => {
                            handleToChange(option);
                            setToOpen(false);
                          }}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                            active
                              ? 'bg-mirai-50 text-mirai-700 dark:bg-mirai-500/15 dark:text-mirai-200'
                              : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg',
                              visual.iconBox,
                            )}
                          >
                            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            {TARGET_LABEL[option] ?? option}
                            {disabled ? ' — belum didukung' : ''}
                          </span>
                          {active ? (
                            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Bagian bawah: upload & hasil */}
        <div className="p-5 sm:p-8 max-w-3xl mx-auto space-y-5">
          <input
            ref={fileInputRef}
            id="file-input"
            type="file"
            className="hidden"
            accept={ACCEPT_ATTRIBUTE}
            onChange={handleInputChange}
          />

          {pdfOfficeNote ? (
            <div
              id="pdf-office-notice"
              role="note"
              aria-live="polite"
              className="flex items-start gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 text-[11px] leading-relaxed text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 sm:text-xs"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{pdfOfficeNote}</p>
            </div>
          ) : null}

          {isSameFormat ? (
            <div
              id="same-format-warning"
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200/90 bg-rose-50/80 px-3.5 py-3 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Format asal dan tujuan sama. Pilih format tujuan lain.</span>
            </div>
          ) : null}

          {file && !targetSupported && !isSameFormat ? (
            <div
              id="unsupported-warning"
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3.5 py-3 text-xs font-medium text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
            >
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Konversi {effectiveSource.toUpperCase()} → {toFormat.toUpperCase()} belum didukung.
              </span>
            </div>
          ) : null}

          {!file ? (
            <div
              id="dropzone"
              role="button"
              tabIndex={0}
              onClick={handleDropzoneClick}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={cn(
                'rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                isDragging
                  ? 'border-mirai-400 bg-mirai-50/60 dark:border-mirai-500/70 dark:bg-mirai-500/10'
                  : 'border-slate-200 bg-slate-50/40 hover:border-mirai-400 hover:bg-mirai-50/30 dark:border-slate-700 dark:bg-canvas-dark/30 dark:hover:border-mirai-500/60',
              )}
            >
              <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200">
                <UploadCloud className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="mb-1 text-sm font-bold text-slate-900 dark:text-white">
                Pilih atau seret dokumen ke sini
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                PDF, Word, Excel, PPT, JPG, PNG &amp; WebP (maks. 50 MB)
              </p>
            </div>
          ) : outputState === 'loading' ? (
            <div
              id="output-loading"
              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-8 text-center dark:border-slate-800 dark:bg-canvas-dark/40 sm:p-10"
            >
              <div className="mx-auto mb-4 h-12 w-12 animate-spin rounded-full border-[3px] border-mirai-100 border-t-mirai-500 dark:border-mirai-500/20 dark:border-t-mirai-500" />
              <p className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {progress}%
              </p>
              <p id="loading-sub" className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {loadingMessage || 'Memproses dokumen...'}
              </p>
              <div className="mx-auto mt-4 h-2 w-full max-w-xs overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  id="progress-bar"
                  className="h-full rounded-full bg-mirai-500 transition-all duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
              {queueNote ? (
                <p className="mx-auto mt-3 max-w-xs text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {queueNote}
                </p>
              ) : null}
            </div>
          ) : outputState === 'done' && output ? (
            <div id="output-done" className="space-y-4">
              <div className="space-y-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/60 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10 sm:p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white">
                    <Check className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p
                      id="out-name"
                      className="truncate text-sm font-bold text-slate-900 dark:text-white"
                    >
                      {`${outputName.trim() || baseNameOf(output.filename)}.${toFormat}`}
                    </p>
                    <p
                      id="out-meta"
                      className="mt-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      {compressEnabled && compressibleOutput
                        ? `~${formatSize(compressEstimate)} (Terkompresi) • Siap diunduh`
                        : `${formatSize(output.blob.size)} • Siap diunduh`}
                    </p>
                  </div>
                </div>

                {pdfOfficeNote ? (
                  <p
                    id="pdf-office-result-reminder"
                    className="flex items-start gap-1.5 px-0.5 text-[11px] font-medium leading-snug text-amber-700 dark:text-amber-300"
                  >
                    <Info className="mt-[1px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      Cek ulang tabel dan margin hasil sebelum dikirim karena tata letak bisa perlu
                      dirapikan manual.
                    </span>
                  </p>
                ) : null}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className={cn(!compressibleOutput && 'sm:col-span-2')}>
                    <label
                      htmlFor="output-filename-input"
                      className="mb-1.5 block text-xs font-medium text-slate-500 dark:text-slate-400"
                    >
                      Nama file hasil
                    </label>
                    <FilenameInput
                      id="output-filename-input"
                      value={outputName}
                      onValueChange={setOutputName}
                      extension={`.${toFormat}`}
                      placeholder="nama_file_hasil"
                    />
                  </div>

                  {compressibleOutput ? (
                    <div className="space-y-2.5 rounded-xl border border-emerald-200/70 bg-white/80 p-3.5 dark:border-emerald-500/20 dark:bg-canvas-dark/60">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            Kompres ukuran file
                          </p>
                          <p
                            id="compress-estimate"
                            className="mt-0.5 text-[11px] leading-snug text-slate-400 dark:text-slate-500"
                          >
                            {compressEnabled
                              ? `Estimasi ukuran: ~${formatSize(compressEstimate)} (hemat ${COMPRESS_SAVED_PCT[compressLevel]}%)`
                              : 'Aktifkan untuk memperkecil ukuran hasil'}
                          </p>
                        </div>
                        <Toggle
                          id="toggle-compress"
                          checked={compressEnabled}
                          onCheckedChange={setCompressEnabled}
                          aria-label="Kompres ukuran file"
                        />
                      </div>

                      {compressEnabled ? (
                        <div id="compress-options" className="grid grid-cols-3 gap-1.5 pt-1">
                          {(
                            [
                              ['ringan', 'Ringan'],
                              ['sedang', 'Sedang'],
                              ['maksimal', 'Maksimal'],
                            ] as Array<[CompressLevel, string]>
                          ).map(([level, label]) => {
                            const active = compressLevel === level;
                            return (
                              <button
                                key={level}
                                type="button"
                                data-level={level}
                                aria-pressed={active}
                                onClick={() => setCompressLevel(level)}
                                className={cn(
                                  'h-9 rounded-lg border px-2 text-xs font-semibold transition-colors sm:h-8 sm:text-[11px]',
                                  active
                                    ? 'border-mirai-500 bg-mirai-50 text-mirai-600 dark:bg-mirai-500/15 dark:text-mirai-200'
                                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800',
                                )}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      {showOfficeNote ? (
                        <p
                          id="office-compress-note"
                          className="pt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400"
                        >
                          Hanya mengompres gambar, tata letak &amp; rumus tetap aman.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  id="btn-download"
                  variant="dark-contrast"
                  size="lg"
                  className="h-11 w-full sm:flex-1"
                  disabled={isDownloading}
                  onClick={() => {
                    void handleDownload();
                  }}
                >
                  {isDownloading ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{isDownloading ? 'Menyiapkan unduhan...' : 'Unduh Hasil Konversi'}</span>
                </Button>
                <Button
                  id="btn-convert-another"
                  variant="outline"
                  size="lg"
                  className="h-11 w-full sm:flex-1"
                  onClick={() => applyFile(null)}
                >
                  Konversi File Lain
                </Button>
              </div>
            </div>
          ) : (
            <div id="selected-file" className="space-y-5">
              <div className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-700 dark:bg-canvas-dark sm:p-4">
                <span
                  className={cn(
                    'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[11px] font-extrabold sm:h-12 sm:w-12',
                    fileVisual.badge,
                  )}
                >
                  {((detectedFormat ?? extensionOf(file.name)) || fromFormat).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p
                    title={file.name}
                    className="truncate text-sm font-bold text-slate-900 dark:text-white"
                  >
                    {file.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {formatSize(file.size)} • Siap dikonversi
                  </p>
                </div>
                <button
                  id="btn-remove-file"
                  type="button"
                  title="Hapus file"
                  aria-label="Hapus file"
                  onClick={() => applyFile(null)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center justify-between px-1 text-xs">
                <span className="font-medium text-slate-500 dark:text-slate-400">
                  Format: {((detectedFormat ?? fromFormat) || 'pdf').toUpperCase()}
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="-mr-2 rounded-lg px-2.5 py-1.5 font-semibold text-mirai-600 transition-colors hover:bg-mirai-50 dark:text-mirai-200 dark:hover:bg-mirai-500/10"
                >
                  Ganti file
                </button>
              </div>

              <Button
                id="btn-convert"
                variant="primary"
                size="lg"
                className="h-11 w-full"
                disabled={!canConvert}
                onClick={() => {
                  void handleConvert();
                }}
              >
                <span>Konversi ke {toFormat.toUpperCase()} Sekarang</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
