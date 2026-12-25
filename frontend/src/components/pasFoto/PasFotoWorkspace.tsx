'use client';

import {
  PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  LoaderCircle,
  SlidersHorizontal,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dropzone } from '@/components/ui/Dropzone';
import { Input } from '@/components/ui/Input';
import { RadioCard } from '@/components/ui/RadioCard';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import { segmentForeground } from '@/lib/pasFoto/aiClient';
import {
  BACKGROUND_OPTIONS,
  type BackgroundOption,
  type ColorMode,
  DEFAULT_CUSTOM_BG,
  DPI_OPTIONS,
  getBackgroundColor,
  getBackgroundLabel,
  type LayoutType,
  MIX_DEFAULT_QUANTITY,
  MIX_MAX_QUANTITY,
  MIX_QUEUE_ORDER,
  type MixQuantities,
  type PhotoSizeKey,
  SINGLE_SIZE_CM,
} from '@/lib/pasFoto/constants';
import { rgbaToImageData } from '@/lib/pasFoto/foreground';
import {
  type CropTransform,
  getLayoutPlacements,
  renderA4Page,
  renderCroppedPhoto,
} from '@/lib/pasFoto/layout';
import {
  describeApiError,
  downloadJobFile,
  removeBgPhoto,
  waitForJob,
} from '@/lib/api';

const ACCEPTED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const SIZE_CARDS: Array<{
  value: PhotoSizeKey;
  title: string;
  description: string;
  badge: string;
  badgeVariant: 'slate' | 'indigo';
}> = [
  {
    value: '2x3',
    title: 'Ukuran 2 × 3 cm',
    description: '64 Lembar · Susunan Portrait (8×8) · Spasi 4mm',
    badge: '8×8',
    badgeVariant: 'slate',
  },
  {
    value: '3x4',
    title: 'Ukuran 3 × 4 cm',
    description: '30 Lembar · Susunan Portrait (5×6) · Spasi 4mm',
    badge: 'Populer',
    badgeVariant: 'indigo',
  },
  {
    value: '4x6',
    title: 'Ukuran 4 × 6 cm',
    description: '16 Lembar · Susunan Portrait (4×4) · Spasi 4mm',
    badge: '4×4',
    badgeVariant: 'slate',
  },
];

const COLOR_MODES: Array<{ value: ColorMode; label: string }> = [
  { value: 'color', label: 'Color' },
  { value: 'bw', label: 'BW' },
  { value: 'half', label: '½ Color' },
];

const CHECKERBOARD_CLASS =
  'bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:16px_16px] dark:bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)]';

const SELECT_CLASS =
  'appearance-none w-full h-10 pl-3 pr-9 text-sm font-medium rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-mirai-500/30 focus:border-mirai-500 transition-colors cursor-pointer truncate';

function SelectChevron() {
  return (
    <svg
      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500"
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

function loadImageFromFile(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode uploaded image'));
    };
    image.src = url;
  });
}

function imageElementToCanvas(image: HTMLImageElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(image, 0, 0);
  return canvas;
}

function imageDataToCanvas(imageData: ImageData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = imageData.width;
  canvas.height = imageData.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.putImageData(imageData, 0, 0);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Canvas toBlob failed'));
    }, 'image/png');
  });
}

function clampOffset(value: number): number {
  return Math.max(-1, Math.min(1, value));
}

function triggerDownload(href: string, filename: string): void {
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function segmentViaServer(
  source: HTMLCanvasElement,
): Promise<HTMLCanvasElement> {
  const blob = await canvasToBlob(source);
  const file = new File([blob], 'foto.png', { type: 'image/png' });
  const accepted = await removeBgPhoto({ file });
  const status = await waitForJob(accepted.jobId, {
    intervalMs: 1000,
    timeoutMs: 180_000,
  });
  if (status.status !== 'done') {
    throw new Error(status.error || 'Server gagal menghapus latar foto.');
  }
  const resultBlob = await downloadJobFile(accepted.jobId);
  const image = await loadImageFromFile(resultBlob);
  return imageElementToCanvas(image);
}

export function PasFotoWorkspace() {
  const { toast: showToast } = useToast();

  const [originalPhoto, setOriginalPhoto] = useState<HTMLCanvasElement | null>(
    null,
  );
  const [foregroundPhoto, setForegroundPhoto] =
    useState<HTMLCanvasElement | null>(null);
  const [bgOption, setBgOption] = useState<BackgroundOption>('original');
  const [customColor, setCustomColor] = useState(DEFAULT_CUSTOM_BG);
  const [isProcessing, setIsProcessing] = useState(false);
  const [aiStatusText, setAiStatusText] = useState(
    'Memproses latar belakang dengan AI...',
  );
  const [step, setStep] = useState<1 | 2>(1);

  // Tahap 1: satuan
  const [singleSize, setSingleSize] = useState<PhotoSizeKey>('3x4');
  const [dpi, setDpi] = useState(300);
  const [maxKb, setMaxKb] = useState('0');
  const [singleFilename, setSingleFilename] = useState('pas_foto');
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);

  // Tahap 2: layout A4
  const [layoutType, setLayoutType] = useState<LayoutType>('3x4');
  const [colorMode, setColorMode] = useState<ColorMode>('color');
  const [quantities, setQuantities] = useState<MixQuantities>({
    ...MIX_DEFAULT_QUANTITY,
  });
  const [a4Filename, setA4Filename] = useState('Layout_PasFoto_A4');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingSingle, setIsDownloadingSingle] = useState(false);

  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const foregroundRef = useRef<HTMLCanvasElement | null>(null);
  const bgOptionRef = useRef<BackgroundOption>('original');
  const requestTokenRef = useRef(0);
  const isProcessingRef = useRef(false);
  const cropCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);

  const spec = SINGLE_SIZE_CM[singleSize];
  const pixelWidth = Math.round((spec.w / 2.54) * dpi);
  const pixelHeight = Math.round((spec.h / 2.54) * dpi);
  const selectedBgColor = getBackgroundColor(bgOption, customColor);
  const isTransparentBg = bgOption === 'transparent';

  const sourcePhoto = useMemo(() => {
    if (!originalPhoto) return null;
    if (bgOption !== 'original' && foregroundPhoto) return foregroundPhoto;
    return originalPhoto;
  }, [originalPhoto, foregroundPhoto, bgOption]);

  const showAiLoading = isProcessing && bgOption !== 'original';

  const overCapacity = useMemo(() => {
    if (layoutType !== 'custom') return false;
    return getLayoutPlacements('custom', quantities).overCapacity;
  }, [layoutType, quantities]);

  // Render canvas crop interaktif Tahap 1.
  useEffect(() => {
    if (!sourcePhoto) return;
    const canvas = cropCanvasRef.current;
    if (!canvas) return;
    const ratio = spec.ratio;
    const outW = 520;
    const outH = Math.round(outW / ratio);
    if (canvas.width !== outW) canvas.width = outW;
    if (canvas.height !== outH) canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, outW, outH);
    if (selectedBgColor) {
      ctx.fillStyle = selectedBgColor;
      ctx.fillRect(0, 0, outW, outH);
    }
    const imgRatio = sourcePhoto.width / Math.max(1, sourcePhoto.height);
    let drawW: number;
    let drawH: number;
    if (imgRatio > ratio) {
      drawH = outH * cropZoom;
      drawW = drawH * imgRatio;
    } else {
      drawW = outW * cropZoom;
      drawH = drawW / imgRatio;
    }
    const maxPanX = Math.max(0, (drawW - outW) / 2);
    const maxPanY = Math.max(0, (drawH - outH) / 2);
    const x = (outW - drawW) / 2 + clampOffset(cropOffsetX) * maxPanX;
    const y = (outH - drawH) / 2 + clampOffset(cropOffsetY) * maxPanY;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourcePhoto, x, y, drawW, drawH);
  }, [sourcePhoto, spec.ratio, selectedBgColor, cropZoom, cropOffsetX, cropOffsetY]);

  // Render pratinjau A4 Tahap 2.
  useEffect(() => {
    if (step !== 2 || !sourcePhoto) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const layoutBg = selectedBgColor ?? '#ffffff';
    renderA4Page(
      canvas,
      sourcePhoto,
      { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY },
      layoutBg,
      layoutType,
      colorMode,
      quantities,
    );
  }, [
    step,
    sourcePhoto,
    selectedBgColor,
    cropZoom,
    cropOffsetX,
    cropOffsetY,
    layoutType,
    colorMode,
    quantities,
  ]);

  useEffect(() => {
    return () => {
      requestTokenRef.current += 1;
    };
  }, []);

  async function startSegmentation(sourceCanvas: HTMLCanvasElement) {
    if (isProcessingRef.current) return;
    const token = ++requestTokenRef.current;
    isProcessingRef.current = true;
    setIsProcessing(true);
    setAiStatusText('Memproses latar belakang dengan AI...');

    try {
      let foregroundCanvas: HTMLCanvasElement;
      try {
        foregroundCanvas = await segmentViaServer(sourceCanvas);
      } catch (serverError) {
        console.warn('Server remove-bg gagal, fallback ke AI lokal:', serverError);
        const result = await segmentForeground(sourceCanvas, (progress) => {
          if (requestTokenRef.current !== token) return;
          setAiStatusText(progress.message);
        });
        if (requestTokenRef.current !== token) return;
        foregroundCanvas = imageDataToCanvas(
          rgbaToImageData(result.rgba, result.width, result.height),
        );
      }
      if (requestTokenRef.current !== token) return;
      foregroundRef.current = foregroundCanvas;
      setForegroundPhoto(foregroundCanvas);
    } catch (error) {
      if (requestTokenRef.current !== token) return;
      console.error('AI Background Removal Error:', error);
      if (bgOptionRef.current !== 'original') {
        bgOptionRef.current = 'original';
        setBgOption('original');
        showToast(
          describeApiError(error) !== 'Terjadi kesalahan tak terduga. Coba lagi.'
            ? 'Gagal menghapus latar foto. Periksa koneksi lalu coba lagi.'
            : 'Gagal menghapus latar foto. Periksa koneksi lalu coba lagi.',
          'error',
        );
      }
    } finally {
      if (requestTokenRef.current === token) {
        isProcessingRef.current = false;
        setIsProcessing(false);
      }
    }
  }

  function handleSelectBackground(option: BackgroundOption) {
    bgOptionRef.current = option;
    setBgOption(option);
    if (!originalRef.current || option === 'original') return;
    if (!foregroundRef.current && !isProcessingRef.current) {
      void startSegmentation(originalRef.current);
    }
  }

  function applyCustomColor(value: string) {
    setCustomColor(value);
    if (bgOptionRef.current !== 'custom') {
      handleSelectBackground('custom');
    } else if (!foregroundRef.current && originalRef.current && !isProcessingRef.current) {
      void startSegmentation(originalRef.current);
    }
  }

  async function handleFiles(files: File[]) {
    const file = files[0];
    if (!file) return;
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      showToast('Mohon unggah file berupa gambar (JPG, PNG, atau WebP).', 'error');
      return;
    }
    try {
      const image = await loadImageFromFile(file);
      const canvas = imageElementToCanvas(image);

      requestTokenRef.current += 1;
      isProcessingRef.current = false;
      setIsProcessing(false);
      originalRef.current = canvas;
      foregroundRef.current = null;
      setOriginalPhoto(canvas);
      setForegroundPhoto(null);
      setCropZoom(1);
      setCropOffsetX(0);
      setCropOffsetY(0);
      setStep(1);

      const baseName = file.name.replace(/\.[^/.]+$/, '') || 'foto';
      setSingleFilename(`${baseName}_pasfoto`);
      setA4Filename(`${baseName}_A4`);

      if (bgOptionRef.current !== 'original') {
        void startSegmentation(canvas);
      }
    } catch (error) {
      console.error('Image load error:', error);
      showToast('Gagal membaca file gambar. Coba file lain.', 'error');
    }
  }

  function handleStepChange(nextStep: 1 | 2) {
    if (nextStep === 2 && (!originalRef.current || !sourcePhoto)) {
      showToast('Unggah foto terlebih dahulu di Tahap 1.', 'error');
      return;
    }
    setStep(nextStep);
  }

  function handleQuantityChange(size: PhotoSizeKey, rawValue: string) {
    const parsed = Number.parseInt(rawValue, 10);
    const maximum = MIX_MAX_QUANTITY[size];
    const nextValue = Number.isFinite(parsed)
      ? Math.min(maximum, Math.max(0, parsed))
      : 0;
    setQuantities((previous) =>
      previous[size] === nextValue ? previous : { ...previous, [size]: nextValue },
    );
  }

  function clearPhoto() {
    requestTokenRef.current += 1;
    isProcessingRef.current = false;
    setIsProcessing(false);
    originalRef.current = null;
    foregroundRef.current = null;
    setOriginalPhoto(null);
    setForegroundPhoto(null);
    bgOptionRef.current = 'original';
    setBgOption('original');
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
    setSingleFilename('pas_foto');
    setA4Filename('Layout_PasFoto_A4');
    setStep(1);
  }

  function handleCropPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!sourcePhoto) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startOffsetX: cropOffsetX,
      startOffsetY: cropOffsetY,
    };
  }

  function handleCropPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !sourcePhoto) return;
    event.preventDefault();
    const dx = (event.clientX - drag.startX) / 90;
    const dy = (event.clientY - drag.startY) / 110;
    setCropOffsetX(clampOffset(drag.startOffsetX + dx));
    setCropOffsetY(clampOffset(drag.startOffsetY + dy));
  }

  function handleCropPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Pointer capture may already be released by the browser.
    }
  }

  function resetCropPosition() {
    setCropZoom(1);
    setCropOffsetX(0);
    setCropOffsetY(0);
  }

  function autoCenterFace() {
    setCropZoom(1.12);
    setCropOffsetX(0);
    setCropOffsetY(0.25);
  }

  function downloadSinglePhoto() {
    if (!sourcePhoto) {
      showToast('Unggah foto terlebih dahulu.', 'error');
      return;
    }
    if (isDownloadingSingle) return;
    setIsDownloadingSingle(true);
    try {
      const targetW = pixelWidth;
      const targetH = pixelHeight;
      const crop: CropTransform = {
        zoom: cropZoom,
        offsetX: cropOffsetX,
        offsetY: cropOffsetY,
      };
      const rawName = singleFilename.trim() || `PasFoto_${singleSize}_${dpi}dpi`;
      const baseName = rawName.replace(/\.(jpg|jpeg|png)$/i, '') || 'pas_foto';

      if (isTransparentBg) {
        const outCanvas = renderCroppedPhoto(sourcePhoto, targetW, targetH, crop, null);
        triggerDownload(outCanvas.toDataURL('image/png'), `${baseName}.png`);
        showToast(`Pas foto ${baseName}.png berhasil diunduh!`, 'success');
        return;
      }

      const bgFill = selectedBgColor ?? '#ffffff';
      const outCanvas = renderCroppedPhoto(sourcePhoto, targetW, targetH, crop, bgFill);
      let quality = 0.95;
      let dataUrl = outCanvas.toDataURL('image/jpeg', quality);
      const limitKb = Number.parseInt(maxKb, 10) || 0;
      if (limitKb > 0) {
        const maxBytes = limitKb * 1024;
        while (quality > 0.25) {
          const byteLen = Math.round((dataUrl.length - 23) * 0.75);
          if (byteLen <= maxBytes) break;
          quality -= 0.05;
          dataUrl = outCanvas.toDataURL('image/jpeg', quality);
        }
      }
      const finalKb = Math.round(((dataUrl.length - 23) * 0.75) / 1024);
      triggerDownload(dataUrl, `${baseName}.jpg`);
      showToast(`Berhasil diunduh: ${baseName}.jpg (~${finalKb} KB)!`, 'success');
    } catch (error) {
      console.error('Single photo download error:', error);
      showToast('Gagal mengunduh foto. Silakan coba lagi.', 'error');
    } finally {
      setIsDownloadingSingle(false);
    }
  }

  async function downloadA4Pdf() {
    if (!sourcePhoto) {
      showToast('Unggah foto terlebih dahulu.', 'error');
      return;
    }
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const canvas = previewCanvasRef.current;
      if (!canvas) throw new Error('Preview canvas unavailable');
      const layoutBg = selectedBgColor ?? '#ffffff';
      renderA4Page(
        canvas,
        sourcePhoto,
        { zoom: cropZoom, offsetX: cropOffsetX, offsetY: cropOffsetY },
        layoutBg,
        layoutType,
        colorMode,
        quantities,
      );
      const imageData = canvas.toDataURL('image/jpeg', 1.0);
      pdf.addImage(imageData, 'JPEG', 0, 0, 210, 297);
      const baseName =
        a4Filename.trim().replace(/\.pdf$/i, '') ||
        `Layout_PasFoto_${layoutType}_SiapCetak`;
      pdf.save(`${baseName}.pdf`);
      showToast(`${baseName}.pdf siap cetak berhasil diunduh!`, 'success');
    } catch (error) {
      console.error('PDF export error:', error);
      showToast('Gagal menyimpan PDF. Coba lagi.', 'error');
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  const hasPhoto = Boolean(sourcePhoto);
  const suffix = isTransparentBg ? '.png' : '.jpg';
  const singleButtonLabel = isTransparentBg
    ? 'Unduh Pas Foto (PNG Transparan)'
    : 'Buat & Unduh Pas Foto';

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-8 sm:pt-10 pb-12">
      <div className="text-center max-w-2xl mx-auto mb-6 sm:mb-8">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2.5">
          Buat Pas Foto{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            3×4, 2×3, dan 4×6
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Potong foto dengan DPI presisi, ganti latar merah/biru/putih atau
          transparan, atur posisi wajah, lalu susun ke kertas A4 siap cetak.
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="px-4 sm:px-6 py-3 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-100/80 dark:bg-canvas-dark p-1 rounded-xl border border-slate-200/70 dark:border-slate-800 w-full sm:w-auto">
            <button
              type="button"
              id="tab-step-1"
              onClick={() => handleStepChange(1)}
              aria-current={step === 1 ? 'step' : undefined}
              className={cn(
                'flex-1 sm:flex-initial min-h-[44px] py-2 px-3.5 rounded-lg font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                step === 1
                  ? 'bg-mirai-500 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              <span
                className={cn(
                  'w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0',
                  step === 1 ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800',
                )}
              >
                1
              </span>
              <span>Pas Foto Satuan</span>
            </button>
            <button
              type="button"
              id="tab-step-2"
              onClick={() => handleStepChange(2)}
              aria-current={step === 2 ? 'step' : undefined}
              className={cn(
                'flex-1 sm:flex-initial min-h-[44px] py-2 px-3.5 rounded-lg font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                step === 2
                  ? 'bg-mirai-500 text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
              )}
            >
              <span
                className={cn(
                  'w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0',
                  step === 2 ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-800',
                )}
              >
                2
              </span>
              <span>Layout Cetak A4</span>
            </button>
          </div>
        </div>

        {step === 1 ? (
          <div
            id="step-1-panel"
            className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80"
          >
            <div className="lg:col-span-5 p-5 sm:p-7 bg-slate-50/50 dark:bg-canvas-dark/30 flex flex-col items-center justify-center">
              {!originalPhoto ? (
                <Dropzone
                  inputId="image-upload"
                  accept="image/jpeg,image/png,image/webp"
                  onFiles={(files) => {
                    void handleFiles(files);
                  }}
                  icon={<Camera className="w-6 h-6" aria-hidden="true" />}
                  title="Pilih Foto Anda"
                  description="Seret ke sini atau klik untuk unggah (JPG, PNG, WebP)"
                  className="w-full max-w-[240px] sm:max-w-[280px] aspect-[3/4]"
                />
              ) : (
                <div className="w-full flex flex-col items-center">
                  <input
                    id="image-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                  />
                  <div
                    id="crop-frame"
                    onPointerDown={handleCropPointerDown}
                    onPointerMove={handleCropPointerMove}
                    onPointerUp={handleCropPointerUp}
                    onPointerCancel={handleCropPointerUp}
                    style={{ aspectRatio: `${spec.w} / ${spec.h}` }}
                    className={cn(
                      'relative w-full max-w-[240px] sm:max-w-[280px] rounded-xl overflow-hidden border-2 border-slate-200 dark:border-slate-700 shadow-md cursor-grab active:cursor-grabbing select-none touch-none',
                      CHECKERBOARD_CLASS,
                      isTransparentBg && 'border-dashed border-mirai-400',
                    )}
                  >
                    <canvas
                      ref={cropCanvasRef}
                      id="crop-canvas"
                      aria-label="Pratinjau crop pas foto"
                      className="w-full h-full block pointer-events-none"
                    />
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l border-dashed border-white/80" />
                      <div className="absolute left-0 right-0 top-[8%] border-t border-dashed border-white/80" />
                      <div className="absolute left-0 right-0 top-[76%] border-t border-dashed border-white/80" />
                    </div>
                  </div>

                  <button
                    type="button"
                    id="btn-auto-position"
                    onClick={autoCenterFace}
                    className="mt-3.5 inline-flex items-center gap-2 min-h-[40px] px-3.5 py-1.5 rounded-xl bg-white dark:bg-surface-dark border border-slate-200 dark:border-slate-700 hover:border-mirai-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors shadow-sm"
                  >
                    <span className="text-mirai-500 text-[12px] leading-none" aria-hidden="true">
                      ⤢
                    </span>
                    <span>Atur Posisi Otomatis</span>
                  </button>

                  <p
                    id="auto-pos-hint"
                    className="mt-2.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 text-center max-w-[270px] leading-snug"
                  >
                    Geser gambar untuk mengatur posisi wajah, atau gunakan slider di bawah.
                  </p>

                  <div className="w-full max-w-[270px] mt-3 flex items-center gap-2.5">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0">
                      Perbesar
                    </span>
                    <input
                      id="zoom-slider"
                      type="range"
                      min={1}
                      max={3}
                      step={0.02}
                      value={cropZoom}
                      aria-label="Perbesar foto"
                      onChange={(event) =>
                        setCropZoom(Number.parseFloat(event.target.value) || 1)
                      }
                      className="flex-1 accent-mirai-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={resetCropPosition}
                      className="text-xs font-semibold text-slate-500 hover:text-mirai-600 dark:text-slate-400 dark:hover:text-mirai-200 shrink-0 transition-colors"
                    >
                      Atur ulang
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={clearPhoto}
                    className="mt-3 min-h-[36px] text-xs font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors inline-flex items-center gap-1"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    Ganti / hapus foto
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="single-size-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      Ukuran pas foto
                    </label>
                    <div className="relative">
                      <select
                        id="single-size-select"
                        value={singleSize}
                        onChange={(event) =>
                          setSingleSize(event.target.value as PhotoSizeKey)
                        }
                        className={SELECT_CLASS}
                      >
                        <option value="2x3">2 × 3 cm</option>
                        <option value="3x4">3 × 4 cm</option>
                        <option value="4x6">4 × 6 cm</option>
                      </select>
                      <SelectChevron />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="dpi-select"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                    >
                      Resolusi cetak (DPI)
                    </label>
                    <div className="relative">
                      <select
                        id="dpi-select"
                        value={String(dpi)}
                        onChange={(event) =>
                          setDpi(Number.parseInt(event.target.value, 10) || 300)
                        }
                        className={SELECT_CLASS}
                      >
                        {DPI_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <SelectChevron />
                    </div>
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-canvas-dark border border-slate-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                  Hasil akhir:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {pixelWidth} × {pixelHeight} piksel
                  </strong>{' '}
                  pada {dpi} DPI, setara {spec.label} saat dicetak.
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Warna latar
                    </label>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-mirai-50 dark:bg-mirai-500/20 text-mirai-600 dark:text-mirai-200">
                      AI Otomatis
                    </span>
                  </div>
                  <div
                    className={cn(
                      'grid grid-cols-3 sm:grid-cols-6 gap-1.5 sm:gap-2',
                      !originalPhoto && 'opacity-50 pointer-events-none',
                    )}
                  >
                    {BACKGROUND_OPTIONS.map((option) => {
                      const active = bgOption === option.value;
                      return (
                        <label
                          key={option.value}
                          className={cn(
                            'relative flex items-center justify-center gap-1 min-h-[44px] px-1.5 sm:px-2 border rounded-xl cursor-pointer text-xs font-semibold transition-all bg-white dark:bg-canvas-dark',
                            active
                              ? 'border-mirai-500 ring-2 ring-mirai-500/20 text-mirai-700 dark:text-mirai-200'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-mirai-300',
                          )}
                          title={
                            option.value === 'transparent'
                              ? 'Hapus latar (PNG Transparan)'
                              : option.value === 'custom'
                                ? 'Pilih warna bebas'
                                : undefined
                          }
                        >
                          <input
                            type="radio"
                            name="bgColorOption"
                            value={option.value}
                            checked={active}
                            disabled={!originalPhoto}
                            onChange={() => handleSelectBackground(option.value)}
                            className="sr-only"
                          />
                          {option.value === 'original' ? (
                            <span className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600 bg-gradient-to-tr from-slate-200 via-white to-slate-300 shrink-0" />
                          ) : option.value === 'transparent' ? (
                            <span
                              className={cn(
                                'w-3.5 h-3.5 rounded border border-slate-300 dark:border-slate-600 shrink-0',
                                CHECKERBOARD_CLASS,
                              )}
                            />
                          ) : option.value === 'custom' ? (
                            <span className="relative w-3.5 h-3.5 rounded overflow-hidden border border-slate-300 dark:border-slate-600 shrink-0">
                              <input
                                id="custom-bg-picker"
                                type="color"
                                aria-label="Pilih warna background kustom"
                                value={customColor}
                                disabled={!originalPhoto}
                                onInput={(event) =>
                                  applyCustomColor(event.currentTarget.value)
                                }
                                onChange={(event) =>
                                  applyCustomColor(event.currentTarget.value)
                                }
                                className="absolute -inset-2 w-8 h-8 cursor-pointer border-0 p-0 bg-transparent"
                              />
                            </span>
                          ) : (
                            <span
                              className={cn(
                                'w-3.5 h-3.5 rounded shrink-0',
                                option.value === '#ffffff'
                                  ? 'border border-slate-300'
                                  : 'border border-black/10',
                              )}
                              style={{ backgroundColor: option.swatch }}
                            />
                          )}
                          <span className="truncate">{option.label}</span>
                        </label>
                      );
                    })}
                  </div>

                  <div
                    id="ai-bg-loading"
                    role="status"
                    aria-live="polite"
                    className={cn(
                      'mt-3 bg-mirai-50 dark:bg-mirai-500/15 border border-mirai-200 dark:border-mirai-500/30 rounded-xl p-3 items-center gap-3',
                      showAiLoading ? 'flex' : 'hidden',
                    )}
                  >
                    <LoaderCircle
                      className="w-5 h-5 animate-spin text-mirai-600 dark:text-mirai-200 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        Memproses latar belakang dengan AI...
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-300">
                        {aiStatusText}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5 gap-2">
                    <label
                      htmlFor="max-kb-input"
                      className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Batas ukuran berkas (KB, opsional)
                    </label>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      Isi 0 untuk kualitas maksimal
                    </span>
                  </div>
                  <Input
                    id="max-kb-input"
                    type="number"
                    min={0}
                    step={10}
                    value={maxKb}
                    onChange={(event) => setMaxKb(event.target.value)}
                    placeholder="Contoh: 200"
                    className="h-10 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="single-filename-input"
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    Nama file hasil
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark overflow-hidden focus-within:ring-2 focus-within:ring-mirai-500/30 focus-within:border-mirai-500">
                    <input
                      id="single-filename-input"
                      type="text"
                      value={singleFilename}
                      onChange={(event) => setSingleFilename(event.target.value)}
                      placeholder="Contoh: PasFoto_Budi_3x4"
                      className="flex-1 h-10 px-3.5 text-sm bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none min-w-0"
                    />
                    <span
                      id="single-ext-suffix"
                      className="h-10 px-3 bg-slate-50 dark:bg-slate-800/80 border-l border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center shrink-0"
                    >
                      {suffix}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Button
                  type="button"
                  id="btn-download-single"
                  size="lg"
                  disabled={!hasPhoto || isDownloadingSingle}
                  onClick={downloadSinglePhoto}
                  className="flex-1 min-h-11"
                >
                  {isDownloadingSingle ? (
                    <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{singleButtonLabel}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={!hasPhoto}
                  onClick={() => handleStepChange(2)}
                  className="shrink-0 min-h-11"
                >
                  <span>Susun ke A4</span>
                  <ArrowRight className="w-3.5 h-3.5 text-mirai-500" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div
            id="step-2-panel"
            className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80"
          >
            <div className="lg:col-span-5 p-5 sm:p-7 space-y-5">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-0.5">
                  Layout Kertas A4 (300 DPI)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Otomatis memakai hasil crop &amp; warna latar dari Tahap 1.
                </p>
              </div>

              <div className="space-y-2.5">
                {SIZE_CARDS.map((card) => (
                  <RadioCard
                    key={card.value}
                    name="layoutSize"
                    value={card.value}
                    checked={layoutType === card.value}
                    onCheckedChange={(checked) => {
                      if (checked) setLayoutType(card.value);
                    }}
                    title={card.title}
                    description={card.description}
                    badge={
                      <Badge
                        variant={card.badgeVariant}
                        size="sm"
                        className={
                          card.badgeVariant === 'slate'
                            ? 'dark:bg-slate-800 dark:text-slate-400'
                            : undefined
                        }
                      >
                        {card.badge}
                      </Badge>
                    }
                    className="items-center"
                  />
                ))}
                <RadioCard
                  name="layoutSize"
                  value="custom"
                  checked={layoutType === 'custom'}
                  onCheckedChange={(checked) => {
                    if (checked) setLayoutType('custom');
                  }}
                  title={
                    <span className="text-mirai-600 dark:text-mirai-200">
                      Mix / Campur Ukuran
                    </span>
                  }
                  description="Atur sendiri jumlah 2×3, 3×4, dan 4×6 dalam 1 lembar A4"
                  icon={<Layers className="w-4 h-4 text-mirai-500/70" aria-hidden="true" />}
                  className="items-center"
                />
              </div>

              {layoutType === 'custom' ? (
                <div
                  id="custom-controls"
                  className="p-4 rounded-xl bg-mirai-50/50 dark:bg-mirai-500/10 border border-mirai-200/70 dark:border-mirai-500/30 space-y-3"
                >
                  <h4 className="text-xs font-bold text-mirai-700 dark:text-mirai-200 flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Atur Kuantitas Foto</span>
                  </h4>
                  <div className="space-y-2.5">
                    {MIX_QUEUE_ORDER.map((size) => (
                      <div key={size} className="flex items-center justify-between gap-3">
                        <label
                          htmlFor={`qty-${size}`}
                          className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                        >
                          {SINGLE_SIZE_CM[size].label}
                        </label>
                        <div className="w-20 shrink-0">
                          <Input
                            id={`qty-${size}`}
                            type="number"
                            min={0}
                            max={MIX_MAX_QUANTITY[size]}
                            step={1}
                            inputMode="numeric"
                            value={quantities[size]}
                            onChange={(event) =>
                              handleQuantityChange(size, event.target.value)
                            }
                            className="text-center text-xs font-bold"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  {overCapacity ? (
                    <div
                      id="custom-warning"
                      role="alert"
                      className="bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg text-[11px] font-semibold flex items-start gap-2"
                    >
                      <TriangleAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                      <p>Kapasitas kertas A4 penuh! Sebagian foto terpotong. Kurangi jumlah kuantitas.</p>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Mode warna cetak
                </h4>
                <div className="grid grid-cols-3 gap-2">
                  {COLOR_MODES.map((mode) => (
                    <RadioCard
                      key={mode.value}
                      name="colorMode"
                      value={mode.value}
                      checked={colorMode === mode.value}
                      onCheckedChange={(checked) => {
                        if (checked) setColorMode(mode.value);
                      }}
                      className="items-center"
                    >
                      <span className="font-semibold text-xs text-slate-800 dark:text-slate-100 leading-tight">
                        {mode.label}
                      </span>
                    </RadioCard>
                  ))}
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => handleStepChange(1)}
                className="w-full"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kembali Edit Posisi &amp; Latar</span>
              </Button>
            </div>

            <div className="lg:col-span-7 p-5 sm:p-7 bg-slate-50/50 dark:bg-canvas-dark/30 flex flex-col items-center justify-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 py-1 px-3 rounded-full border border-emerald-200/80 dark:border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Layout A4 Siap Cetak (300 DPI)
              </span>

              <canvas
                ref={previewCanvasRef}
                id="preview-canvas"
                aria-label="Pratinjau layout pas foto A4 300 DPI"
                className="w-full max-w-[440px] h-auto rounded-lg border border-slate-200 dark:border-slate-700 shadow-md"
              />

              <div className="w-full max-w-[440px]">
                <label
                  htmlFor="a4-filename-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  Nama file PDF A4
                </label>
                <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-canvas-dark overflow-hidden focus-within:ring-2 focus-within:ring-mirai-500/30 focus-within:border-mirai-500">
                  <input
                    id="a4-filename-input"
                    type="text"
                    value={a4Filename}
                    onChange={(event) => setA4Filename(event.target.value)}
                    placeholder="Contoh: Layout_PasFoto_Budi"
                    className="flex-1 h-10 px-3.5 text-sm bg-transparent text-slate-800 dark:text-slate-100 focus:outline-none min-w-0"
                  />
                  <span className="h-10 px-3 bg-slate-50 dark:bg-slate-800/80 border-l border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center shrink-0">
                    .pdf
                  </span>
                </div>
              </div>

              <Button
                type="button"
                id="btn-download-a4"
                size="lg"
                disabled={isDownloadingPdf || !hasPhoto}
                onClick={() => {
                  void downloadA4Pdf();
                }}
                className="w-full max-w-[440px]"
              >
                {isDownloadingPdf ? (
                  <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {isDownloadingPdf
                    ? 'Menyimpan PDF...'
                    : 'Download PDF A4 (Siap Print)'}
                </span>
              </Button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
