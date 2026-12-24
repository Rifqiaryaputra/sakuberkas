'use client';

import { ChangeEvent, DragEvent, MouseEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Download,
  FileText,
  Info,
  LoaderCircle,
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

function SelectChevron({ accent = false }: { accent?: boolean }) {
  return (
    <svg
      className={cn(
        'pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4',
        accent ? 'text-mirai-500 dark:text-mirai-200' : 'text-slate-400 dark:text-slate-500',
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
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

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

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

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-12">
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2.5">
          Konversi{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Dokumen
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Ubah format file PDF, Word, Excel, PowerPoint, hingga Gambar secara bebas seperti Google
          Translate. Cepat, rapi, dan langsung siap unduh.
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {/* Top format selector bar */}
        <div className="px-3.5 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800/80 grid grid-cols-[1fr_auto_1fr] items-end sm:items-center gap-2 sm:gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2.5 min-w-0">
            <label
              htmlFor="select-from"
              className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0 pl-0.5 sm:pl-0"
            >
              Dari
            </label>
            <div className="relative w-full sm:w-52">
              <select
                id="select-from"
                value={fromFormat}
                onChange={(event) => handleFromChange(event.target.value as FormatId)}
                className="appearance-none w-full h-10 sm:h-9 pl-3 pr-9 text-xs sm:text-sm font-medium rounded-xl bg-slate-50 dark:bg-canvas-dark border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 cursor-pointer truncate"
              >
                {SOURCE_FORMATS.map((option) => (
                  <option key={option} value={option}>
                    {SOURCE_LABEL[option] ?? option}
                  </option>
                ))}
              </select>
              <SelectChevron />
            </div>
          </div>

          <button
            id="btn-swap"
            type="button"
            title="Tukar format"
            aria-label="Tukar format"
            onClick={handleSwap}
            className="self-center w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark hover:bg-mirai-50 dark:hover:bg-mirai-500/15 hover:border-mirai-200 hover:text-mirai-600 dark:hover:text-mirai-200 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-all active:scale-95 shrink-0"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-1 sm:gap-2.5 min-w-0">
            <label
              htmlFor="select-to"
              className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0 pl-0.5 sm:pl-0"
            >
              Ke
            </label>
            <div className="relative w-full sm:w-52">
              <select
                id="select-to"
                value={toFormat}
                onChange={(event) => handleToChange(event.target.value as FormatId)}
                className="appearance-none w-full h-10 sm:h-9 pl-3 pr-9 text-xs sm:text-sm font-semibold rounded-xl bg-mirai-50 dark:bg-mirai-500/15 border border-mirai-200 dark:border-mirai-500/30 text-mirai-700 dark:text-mirai-200 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 cursor-pointer truncate"
              >
                {TARGET_FORMATS.map((option) => {
                  const disabled = !isSameFormat && !supportedTargets.includes(option);
                  return (
                    <option key={option} value={option} disabled={disabled}>
                      {TARGET_LABEL[option] ?? option}
                      {disabled ? ' — belum didukung' : ''}
                    </option>
                  );
                })}
              </select>
              <SelectChevron accent />
            </div>
          </div>
        </div>

        {/* Dual pane body */}
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800/80">
          {/* Left: input */}
          <div
            id="dropzone"
            onClick={handleDropzoneClick}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              'p-4 sm:p-7 min-h-[260px] sm:min-h-[340px] flex flex-col justify-between cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/15 transition-colors',
              isDragging && 'bg-mirai-50/50 dark:bg-mirai-500/10',
            )}
          >
            <input
              ref={fileInputRef}
              id="file-input"
              type="file"
              className="hidden"
              accept={ACCEPT_ATTRIBUTE}
              onChange={handleInputChange}
            />

            {!file ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-2xl border-2 border-dashed border-slate-200/90 dark:border-slate-700/80 hover:border-mirai-400 dark:hover:border-mirai-500/70 transition-colors">
                <div className="w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center mb-3.5">
                  <UploadCloud className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Pilih atau seret dokumen ke sini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  PDF, Word, Excel, PPT, JPG, PNG &amp; WebP (maks. 50 MB)
                </p>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center gap-3 py-2">
                <div className="p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark flex items-center gap-3">
                  <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-mirai-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {extensionOf(file.name).toUpperCase() || 'FILE'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p
                      title={file.name}
                      className="text-sm font-bold text-slate-900 dark:text-white truncate"
                    >
                      {file.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {formatSize(file.size)} • Siap dikonversi
                    </p>
                  </div>
                  <button
                    id="btn-remove-file"
                    type="button"
                    title="Hapus file"
                    aria-label="Hapus file"
                    onClick={() => applyFile(null)}
                    className="w-9 h-9 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-mirai-600 dark:text-mirai-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-mirai-500" />
                    Format: {((detectedFormat ?? extensionOf(file.name)) || 'pdf').toUpperCase()}
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="py-1.5 px-2.5 -mr-2 rounded-lg font-semibold text-slate-500 dark:text-slate-400 hover:text-mirai-600 dark:hover:text-mirai-200 hover:bg-mirai-50/70 dark:hover:bg-mirai-500/10 transition-colors"
                  >
                    Ganti file
                  </button>
                </div>
              </div>
            )}

            {/* Convert action */}
            <div className="pt-4 sm:pt-5 space-y-2.5">
              {isSameFormat ? (
                <div
                  id="same-format-warning"
                  role="alert"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium"
                >
                  <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Format asal dan tujuan sama. Pilih format tujuan lain.</span>
                </div>
              ) : file && !targetSupported ? (
                <div
                  id="unsupported-warning"
                  role="alert"
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium"
                >
                  <TriangleAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    Konversi {effectiveSource.toUpperCase()} → {toFormat.toUpperCase()} belum
                    didukung.
                  </span>
                </div>
              ) : null}
              <Button
                id="btn-convert"
                variant="primary"
                size="lg"
                className="w-full h-11"
                disabled={!canConvert}
                onClick={() => {
                  void handleConvert();
                }}
              >
                {outputState === 'loading' ? (
                  <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : null}
                <span>Konversi Sekarang</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Right: output */}
          <div className="p-4 sm:p-7 min-h-[240px] sm:min-h-[340px] flex flex-col justify-between bg-slate-50/40 dark:bg-canvas-dark/30">
            {pdfOfficeNote ? (
              <div
                id="pdf-office-notice"
                role="note"
                aria-live="polite"
                className="mb-4 flex items-start gap-2.5 px-3.5 py-3 rounded-xl border border-amber-200/80 bg-amber-50/70 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 text-[11px] sm:text-xs leading-relaxed"
              >
                <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p>{pdfOfficeNote}</p>
              </div>
            ) : null}
            {outputState === 'idle' ? (
              <div id="output-idle" className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-3.5">
                  <FileText className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Hasil konversi akan muncul di sini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pilih format tujuan di atas lalu klik konversi
                </p>
              </div>
            ) : null}

            {outputState === 'loading' ? (
              <div id="output-loading" className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <div className="w-10 h-10 rounded-full border-[3px] border-mirai-100 dark:border-mirai-500/20 border-t-mirai-500 animate-spin mb-4" />
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Sedang mengonversi dokumen...
                </p>
                <p
                  id="loading-sub"
                  className="text-xs text-slate-500 dark:text-slate-400 mb-4"
                >
                  {loadingMessage || 'Memproses dokumen (0%)'}
                </p>
                <div className="w-full max-w-xs h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    id="progress-bar"
                    className="h-full bg-mirai-500 rounded-full transition-all duration-200"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                {queueNote ? (
                  <p className="mt-3 text-[11px] font-medium text-amber-600 dark:text-amber-400 max-w-xs">
                    {queueNote}
                  </p>
                ) : null}
              </div>
            ) : null}

            {outputState === 'done' && output ? (
              <div id="output-done" className="flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-3.5">
                  <div className="p-3.5 sm:p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 flex items-center gap-3">
                    <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {toFormat.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        id="out-name"
                        className="text-sm font-bold text-slate-900 dark:text-white truncate"
                      >
                        {`${outputName.trim() || baseNameOf(output.filename)}.${toFormat}`}
                      </p>
                      <p
                        id="out-meta"
                        className="text-xs font-medium text-emerald-700 dark:text-emerald-300 mt-0.5"
                      >
                        {compressEnabled && compressibleOutput
                          ? `~${formatSize(compressEstimate)} (Terkompresi) • Siap diunduh`
                          : `${formatSize(output.blob.size)} • Siap diunduh`}
                      </p>
                    </div>
                    <span
                      className="w-7 h-7 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <Check className="w-4 h-4" strokeWidth={2.4} />
                    </span>
                  </div>

                  {pdfOfficeNote ? (
                    <p
                      id="pdf-office-result-reminder"
                      className="flex items-start gap-1.5 px-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 leading-snug"
                    >
                      <Info className="w-3.5 h-3.5 shrink-0 mt-[1px]" aria-hidden="true" />
                      <span>
                        Cek ulang tabel dan margin hasil sebelum dikirim karena tata letak bisa
                        perlu dirapikan manual.
                      </span>
                    </p>
                  ) : null}

                  {/* Rename result */}
                  <div>
                    <label
                      htmlFor="output-filename-input"
                      className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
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

                  {/* Compression toggle (PDF & Office outputs only; gambar/Markdown tidak dikompres) */}
                  {compressibleOutput ? (
                    <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-canvas-dark space-y-2.5">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                            Kompres ukuran file
                          </p>
                          <p
                            id="compress-estimate"
                            className="text-[11px] text-slate-400 dark:text-slate-500 leading-snug mt-0.5"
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
                        <div
                          id="compress-options"
                          className="grid grid-cols-3 gap-1.5 pt-1"
                        >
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
                                  'h-9 sm:h-8 px-2 rounded-lg text-xs sm:text-[11px] font-semibold border transition-colors',
                                  active
                                    ? 'border-mirai-500 bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200'
                                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800',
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
                          className="text-[11px] text-slate-500 dark:text-slate-400 pt-0.5 leading-relaxed"
                        >
                          Hanya mengompres gambar, tata letak &amp; rumus tetap aman.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Download */}
                <Button
                  id="btn-download"
                  variant="dark-contrast"
                  size="lg"
                  className="w-full h-11"
                  disabled={isDownloading}
                  onClick={() => {
                    void handleDownload();
                  }}
                >
                  {isDownloading ? (
                    <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isDownloading ? 'Menyiapkan unduhan...' : 'Unduh Hasil Konversi'}</span>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </main>
  );
}
