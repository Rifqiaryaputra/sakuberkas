'use client';

import { ChangeEvent, DragEvent, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Download,
  FileText,
  LoaderCircle,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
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
import { createSampleFile } from '@/lib/conversion/sample';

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
    if (nextFile.size > MAX_FILE_BYTES) {
      showToast('Ukuran file melebihi batas 50 MB.', 'error');
      return;
    }
    const format = formatFromFilename(nextFile.name);
    if (!format) {
      showToast('Format file tidak didukung. Gunakan PDF, Word, Excel, PPT, atau gambar.', 'error');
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

  function handleSwap() {
    if (fromFormat === 'auto') {
      // Swap uses the detected format when DARI is "Deteksi Otomatis".
      const effective = detectedFormat ?? 'pdf';
      setFromFormat(toFormat);
      setToFormat(effective);
      showToast(
        `Format ditukar: ${(SOURCE_LABEL[toFormat] ?? toFormat).toUpperCase()} → ${effective.toUpperCase()}`,
      );
    } else {
      const previousFrom = fromFormat;
      const previousTo = toFormat;
      setFromFormat(previousTo);
      setToFormat(previousFrom);
      showToast(`Format ditukar: ${previousTo.toUpperCase()} → ${previousFrom.toUpperCase()}`);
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

  async function handleUseSample() {
    try {
      const sample = await createSampleFile(toFormat);
      applyFile(sample.file);
      if (sample.format !== 'md' && (SOURCE_FORMATS as string[]).includes(sample.format)) {
        setFromFormat(sample.format);
      }
      showToast('File sampel berhasil dimuat.', 'success');
    } catch (error) {
      console.error('Sample file error:', error);
      showToast('Gagal membuat file sampel. Coba lagi.', 'error');
    }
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
    setLoadingMessage('Mengunggah file ke VPS API (0%)');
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
      setLoadingMessage('Menunggu antrean di VPS API...');
    } else {
      setQueueNote(null);
      setLoadingMessage('Memproses via VPS API...');
    }
    setProgress(30);

    const finalStatus: JobStatusResponse = await waitForJob(accepted.jobId, {
      intervalMs: 1000,
      timeoutMs: 5 * 60 * 1000,
      signal: controller.signal,
      onUpdate: (status) => {
        if (status.status === 'queued') {
          setLoadingMessage('Menunggu antrean di VPS API...');
          setProgress(30);
        } else if (status.status === 'processing') {
          setLoadingMessage('Memproses via VPS API...');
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

    setLoadingMessage('Mengunduh hasil dari VPS API...');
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
      showToast(`Berhasil dikonversi ke .${toFormat.toUpperCase()}!`, 'success');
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

  const outputMeta = output
    ? `${formatSize(output.blob.size)} • Siap diunduh`
    : '';

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
      <div className="text-center max-w-xl mx-auto mb-8 sm:mb-10">
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-3">
          Konversi{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Dokumen
          </span>
        </h1>
        <p className="text-sm sm:text-[15px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Ubah format file PDF, Word, Excel, PowerPoint, hingga Gambar secara bebas seperti Google
          Translate. Cepat, rapi, dan langsung siap unduh.
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        {/* Top format selector bar */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex-1 flex items-center gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0">
              Dari
            </span>
            <select
              id="select-from"
              value={fromFormat}
              onChange={(event) => handleFromChange(event.target.value as FormatId)}
              className="w-full sm:w-56 h-10 sm:h-9 px-3 text-xs sm:text-sm font-medium rounded-xl bg-slate-50 dark:bg-canvas-dark border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 cursor-pointer"
            >
              {SOURCE_FORMATS.map((option) => (
                <option key={option} value={option}>
                  {SOURCE_LABEL[option] ?? option}
                </option>
              ))}
            </select>
          </div>

          <button
            id="btn-swap"
            type="button"
            title="Tukar format"
            aria-label="Tukar format"
            onClick={handleSwap}
            className="self-center w-10 h-10 sm:w-9 sm:h-9 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark hover:bg-mirai-50 dark:hover:bg-mirai-500/15 hover:border-mirai-200 hover:text-mirai-600 dark:hover:text-mirai-200 text-slate-500 dark:text-slate-400 flex items-center justify-center transition-colors shrink-0"
          >
            <ArrowLeftRight className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="flex-1 flex items-center justify-end gap-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 shrink-0">
              Ke
            </span>
            <select
              id="select-to"
              value={toFormat}
              onChange={(event) => handleToChange(event.target.value as FormatId)}
              className="w-full sm:w-56 h-10 sm:h-9 px-3 text-xs sm:text-sm font-semibold rounded-xl bg-mirai-50 dark:bg-mirai-500/15 border border-mirai-200 dark:border-mirai-500/30 text-mirai-700 dark:text-mirai-200 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 cursor-pointer"
            >
              {TARGET_FORMATS.map((option) => {
                const disabled = !isSameFormat && !supportedTargets.includes(option);
                return (
                  <option key={option} value={option} disabled={disabled}>
                    {TARGET_LABEL[option] ?? option}
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Dual pane body */}
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800/80">
          {/* Left: input */}
          <div
            id="dropzone"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              'p-6 sm:p-8 min-h-[320px] flex flex-col justify-between transition-colors',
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
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6">
                <div className="w-12 h-12 rounded-2xl bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 flex items-center justify-center mb-4">
                  <UploadCloud className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Pilih atau seret dokumen ke sini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Mendukung PDF, Word, Excel, PPT, JPG, PNG, WebP &amp; Markdown
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Pilih File
                </button>
                <button
                  id="btn-use-sample"
                  type="button"
                  onClick={() => {
                    void handleUseSample();
                  }}
                  className="mt-2 px-3.5 py-2 rounded-xl border border-transparent hover:bg-mirai-50 dark:hover:bg-mirai-500/15 text-xs font-semibold text-mirai-600 dark:text-mirai-200 transition-colors inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  Coba pakai file sampel
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col justify-center gap-3 py-2">
                <p className="text-[11px] text-center text-slate-400 dark:text-slate-500">
                  Seret file lain ke sini untuk mengganti
                </p>
                <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700 bg-slate-50/70 dark:bg-canvas-dark flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-mirai-500 text-white font-bold text-xs flex items-center justify-center shrink-0">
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
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/15 flex items-center justify-center transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="text-slate-400 dark:text-slate-500">
                    Klik area ini untuk ganti file
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-mirai-600 dark:text-mirai-200">
                    <span className="w-1.5 h-1.5 rounded-full bg-mirai-500" />
                    Format: {((detectedFormat ?? extensionOf(file.name)) || 'pdf').toUpperCase()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mx-auto text-[11px] font-semibold text-mirai-600 dark:text-mirai-200 hover:underline"
                >
                  Ganti file
                </button>
              </div>
            )}

            {/* Convert action */}
            <div className="pt-5">
              {isSameFormat ? (
                <p
                  id="same-format-warning"
                  className="text-[11px] font-medium text-amber-600 dark:text-amber-400 text-center mb-2"
                >
                  Format asal dan tujuan tidak boleh sama.
                </p>
              ) : file && !targetSupported ? (
                <p
                  id="unsupported-warning"
                  className="text-[11px] font-medium text-amber-600 dark:text-amber-400 text-center mb-2"
                >
                  Konversi {effectiveSource.toUpperCase()} → {toFormat.toUpperCase()} belum
                  didukung.
                </p>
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
          <div className="p-6 sm:p-8 min-h-[320px] flex flex-col justify-center bg-slate-50/40 dark:bg-canvas-dark/30">
            {outputState === 'idle' ? (
              <div id="output-idle" className="flex flex-col items-center justify-center text-center py-6">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center mb-4">
                  <FileText className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Hasil konversi akan muncul di sini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Pilih format tujuan di kanan atas lalu klik konversi
                </p>
              </div>
            ) : null}

            {outputState === 'loading' ? (
              <div id="output-loading" className="flex flex-col items-center justify-center text-center py-6">
                <div className="w-10 h-10 rounded-full border-[3px] border-mirai-100 dark:border-mirai-500/20 border-t-mirai-500 animate-spin mb-4" />
                <p className="text-sm font-bold text-slate-900 dark:text-white mb-1">
                  Sedang mengonversi dokumen...
                </p>
                <p
                  id="loading-sub"
                  className="text-xs text-slate-500 dark:text-slate-400 mb-4"
                >
                  {loadingMessage || 'Memproses...'}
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
              <div id="output-done" className="flex flex-col gap-4">
                <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                    {toFormat.toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                      <Badge variant="emerald" size="sm" dot>
                        Selesai
                      </Badge>
                      <span id="out-engine-badge" className="inline-flex">
                        <Badge
                          variant={output.engine === 'api' ? 'indigo' : 'slate'}
                          size="sm"
                        >
                          {output.engine === 'api' ? 'VPS API' : 'Client-side'}
                        </Badge>
                      </span>
                    </div>
                    <p
                      id="out-name"
                      className="text-sm font-bold text-slate-900 dark:text-white truncate"
                    >
                      {`${outputName.trim() || baseNameOf(output.filename)}.${toFormat}`}
                    </p>
                    <p
                      id="out-meta"
                      className="text-xs text-slate-500 dark:text-slate-400"
                    >
                      {compressEnabled && compressibleOutput
                        ? `~${formatSize(compressEstimate)} (Terkompresi) • ${output.summary}`
                        : outputMeta}
                    </p>
                  </div>
                </div>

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
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Kompres ukuran file
                      </p>
                      <p
                        id="compress-estimate"
                        className="text-[11px] text-slate-400 dark:text-slate-500"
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
                              'py-2 rounded-lg text-[11px] font-semibold border transition-colors',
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
