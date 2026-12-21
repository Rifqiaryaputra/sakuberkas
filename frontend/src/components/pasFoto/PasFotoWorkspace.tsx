'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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
  getBackgroundColor,
  getBackgroundLabel,
  type LayoutType,
  MIX_DEFAULT_QUANTITY,
  MIX_MAX_QUANTITY,
  MIX_QUEUE_ORDER,
  type MixQuantities,
  type PhotoSizeKey,
} from '@/lib/pasFoto/constants';
import { rgbaToImageData } from '@/lib/pasFoto/foreground';
import {
  getLayoutPlacements,
  renderA4Page,
  renderCompositeOnSolidBackground,
} from '@/lib/pasFoto/layout';

interface AiStatus {
  title: string;
  sub: string;
}

const INITIAL_AI_STATUS: AiStatus = {
  title: 'Memproses penggantian warna background...',
  sub: 'Otomatis merapikan tepi rambut & baju dalam kualitas HD.',
};

const COLOR_MODES: Array<{ value: ColorMode; label: string }> = [
  { value: 'color', label: 'Full Color' },
  { value: 'bw', label: 'Hitam Putih' },
  { value: 'half', label: '½ Warna ½ BW' },
];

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
    description: '64 Lembar • Susunan Portrait (8×8) • Spasi 4mm',
    badge: '8×8',
    badgeVariant: 'slate',
  },
  {
    value: '3x4',
    title: 'Ukuran 3 × 4 cm',
    description: '30 Lembar • Susunan Portrait (5×6) • Spasi 4mm',
    badge: 'Populer',
    badgeVariant: 'indigo',
  },
  {
    value: '4x6',
    title: 'Ukuran 4 × 6 cm',
    description: '16 Lembar • Susunan Portrait (4×4) • Spasi 4mm',
    badge: '4×4',
    badgeVariant: 'slate',
  },
];

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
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
  const [aiStatus, setAiStatus] = useState<AiStatus>(INITIAL_AI_STATUS);
  const [step, setStep] = useState<1 | 2>(1);
  const [layoutType, setLayoutType] = useState<LayoutType>('3x4');
  const [colorMode, setColorMode] = useState<ColorMode>('color');
  const [quantities, setQuantities] = useState<MixQuantities>({
    ...MIX_DEFAULT_QUANTITY,
  });
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const foregroundRef = useRef<HTMLCanvasElement | null>(null);
  const bgOptionRef = useRef<BackgroundOption>('original');
  const requestTokenRef = useRef(0);
  const isProcessingRef = useRef(false);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  const selectedBgColor = getBackgroundColor(bgOption, customColor);

  const currentPhoto = useMemo(() => {
    if (!originalPhoto) return null;
    if (!selectedBgColor) return originalPhoto;
    if (!foregroundPhoto) return originalPhoto;
    return renderCompositeOnSolidBackground(foregroundPhoto, selectedBgColor);
  }, [originalPhoto, foregroundPhoto, selectedBgColor]);

  const singlePreviewUrl = useMemo(() => {
    if (!currentPhoto) return null;
    return currentPhoto.toDataURL('image/png');
  }, [currentPhoto]);

  const overCapacity = useMemo(() => {
    if (layoutType !== 'custom') return false;
    return getLayoutPlacements('custom', quantities).overCapacity;
  }, [layoutType, quantities]);

  useEffect(() => {
    if (step !== 2 || !currentPhoto) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderA4Page(canvas, currentPhoto, layoutType, colorMode, quantities);
  }, [step, currentPhoto, layoutType, colorMode, quantities]);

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
    setAiStatus(INITIAL_AI_STATUS);

    try {
      const result = await segmentForeground(sourceCanvas, (progress) => {
        if (requestTokenRef.current !== token) return;
        setAiStatus({
          title: 'Memproses penggantian warna background...',
          sub: progress.message,
        });
      });

      if (requestTokenRef.current !== token) return;

      const foregroundCanvas = imageDataToCanvas(
        rgbaToImageData(result.rgba, result.width, result.height),
      );
      foregroundRef.current = foregroundCanvas;
      setForegroundPhoto(foregroundCanvas);

      if (bgOptionRef.current !== 'original') {
        showToast('Warna background berhasil diganti secara otomatis!', 'success');
      }
    } catch (error) {
      if (requestTokenRef.current !== token) return;
      console.error('AI Background Removal Error:', error);
      if (bgOptionRef.current !== 'original') {
        bgOptionRef.current = 'original';
        setBgOption('original');
        showToast(
          'Gagal mengganti background otomatis. Pastikan koneksi internet stabil.',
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
    handleSelectBackground('custom');
  }

  async function handleFiles(files: File[]) {
    const file = files[0];
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      showToast(
        'Mohon unggah file berupa gambar (JPG, PNG, atau WebP).',
        'error',
      );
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
      setStep(1);

      if (bgOptionRef.current !== 'original') {
        void startSegmentation(canvas);
      }
    } catch (error) {
      console.error('Image load error:', error);
      showToast('Gagal membaca file gambar. Coba file lain.', 'error');
    }
  }

  function handleStepChange(nextStep: 1 | 2) {
    if (nextStep === 2 && !currentPhoto) {
      showToast('Silakan unggah foto terlebih dahulu pada Tahap 1.', 'error');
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
    setStep(1);
  }

  function downloadSinglePhoto() {
    if (!currentPhoto) {
      showToast('Silakan unggah foto terlebih dahulu.', 'error');
      return;
    }

    try {
      const canvas = document.createElement('canvas');
      canvas.width = currentPhoto.width;
      canvas.height = currentPhoto.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(currentPhoto, 0, 0);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `PasFoto_Bg${getBackgroundLabel(bgOption)}_${Date.now()}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      showToast('Pas foto satuan (HD) berhasil diunduh!', 'success');
    } catch (error) {
      console.error('Single photo download error:', error);
      showToast('Gagal mengunduh foto. Silakan coba lagi.', 'error');
    }
  }

  async function handleDownloadPdf() {
    if (!currentPhoto) {
      showToast('Silakan unggah foto terlebih dahulu.', 'error');
      return;
    }
    if (isDownloadingPdf) return;

    const canvas = previewCanvasRef.current;
    if (!canvas) return;

    setIsDownloadingPdf(true);
    try {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => resolve());
      });

      renderA4Page(canvas, currentPhoto, layoutType, colorMode, quantities);
      const imageData = canvas.toDataURL('image/jpeg', 1.0);
      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      pdf.addImage(imageData, 'JPEG', 0, 0, 210, 297);
      pdf.save(`Layout_PasFoto_${layoutType}_SiapCetak.pdf`);

      showToast('PDF A4 siap cetak berhasil diunduh!', 'success');
    } catch (error) {
      console.error('PDF export error:', error);
      showToast('Gagal menyimpan PDF. Coba lagi.', 'error');
    } finally {
      setIsDownloadingPdf(false);
    }
  }

  const showAiLoading = isProcessing && bgOption !== 'original';

  return (
    <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 pb-12 pt-3 sm:pt-4">
      <div className="text-center max-w-2xl mx-auto mb-5 sm:mb-7 px-2">
        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2">
          Generator{' '}
          <span className="bg-gradient-to-r from-mirai-600 to-mirai-500 bg-clip-text text-transparent">
            Pas Foto A4
          </span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
          Otomatis ganti warna background dengan AI, crop presisi, dan susun pas
          foto siap cetak ke kertas A4 (300 DPI).
        </p>
      </div>

      <section className="bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-[0_1px_3px_rgba(15,23,42,0.04)] overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-100 dark:divide-slate-800/80">
          <div className="lg:col-span-6 p-4 sm:p-6 md:p-7">
            <div className="flex items-center gap-1.5 mb-6 bg-slate-100/80 dark:bg-canvas-dark p-1 rounded-xl border border-slate-200/70 dark:border-slate-800">
              <button
                type="button"
                id="tab-step-1"
                onClick={() => handleStepChange(1)}
                aria-current={step === 1 ? 'step' : undefined}
                className={cn(
                  'flex-1 min-h-[44px] py-2.5 px-2 sm:px-3 rounded-lg font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                  step === 1
                    ? 'bg-mirai-500 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
                )}
              >
                <span
                  className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0',
                    step === 1
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-800',
                  )}
                >
                  1
                </span>
                <span>Foto &amp; Background</span>
              </button>
              <button
                type="button"
                id="tab-step-2"
                onClick={() => handleStepChange(2)}
                aria-current={step === 2 ? 'step' : undefined}
                className={cn(
                  'flex-1 min-h-[44px] py-2.5 px-2 sm:px-3 rounded-lg font-semibold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40',
                  step === 2
                    ? 'bg-mirai-500 text-white shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200',
                )}
              >
                <span
                  className={cn(
                    'w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0',
                    step === 2
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-200 dark:bg-slate-800',
                  )}
                >
                  2
                </span>
                <span>Ukuran &amp; Layout A4</span>
              </button>
            </div>

            {step === 1 ? (
              <div id="step-1-panel" className="space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-0.5">
                    1. Unggah &amp; Edit Background
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Unggah foto wajah, lalu pilih warna latar belakang otomatis.
                  </p>
                </div>

                <Dropzone
                  inputId="image-upload"
                  accept="image/jpeg,image/png,image/webp"
                  onFiles={(files) => {
                    void handleFiles(files);
                  }}
                  icon={<Camera className="w-6 h-6" aria-hidden="true" />}
                  title={
                    <span id="upload-title-text">
                      {originalPhoto
                        ? 'Ganti Foto Lain'
                        : 'Pilih Foto Pas Foto Anda'}
                    </span>
                  }
                  description="Format JPG, PNG, WebP (Klik atau seret foto ke sini)"
                />

                <div
                  id="bg-editor-card"
                  aria-disabled={!originalPhoto}
                  className={cn(
                    'transition-opacity duration-300 space-y-4',
                    !originalPhoto && 'opacity-50 pointer-events-none',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-2">
                      <span>Pilih Warna Background</span>
                      <Badge variant="indigo" size="sm">
                        AI Otomatis
                      </Badge>
                    </h4>
                  </div>

                  <div className="grid grid-cols-5 gap-2">
                    {BACKGROUND_OPTIONS.map((option) => (
                      <label
                        key={option.value}
                        className="bg-swatch-card relative flex flex-col items-center justify-center p-2.5 border border-slate-200 dark:border-slate-700 rounded-xl cursor-pointer transition-all bg-white dark:bg-canvas-dark hover:border-mirai-200"
                        title={
                          option.value === 'custom'
                            ? 'Pilih Warna Bebas'
                            : undefined
                        }
                      >
                        <input
                          type="radio"
                          name="bgColorOption"
                          value={option.value}
                          checked={bgOption === option.value}
                          onChange={() => handleSelectBackground(option.value)}
                          disabled={!originalPhoto}
                          className="sr-only"
                        />
                        {option.value === 'original' ? (
                          <span className="w-6 h-6 rounded-full border border-slate-300 dark:border-slate-600 flex items-center justify-center mb-1.5 bg-gradient-to-tr from-slate-200 via-white to-slate-300 dark:from-slate-700 dark:to-slate-500 text-slate-600 dark:text-slate-200">
                            <ImageIcon
                              className="w-3 h-3"
                              aria-hidden="true"
                            />
                          </span>
                        ) : option.value === 'custom' ? (
                          <span className="relative w-6 h-6 rounded-full overflow-hidden border border-slate-300 dark:border-slate-600 shadow-sm mb-1.5 flex items-center justify-center">
                            <input
                              type="color"
                              id="custom-bg-picker"
                              aria-label="Pilih warna background kustom"
                              value={customColor}
                              onInput={(event) =>
                                applyCustomColor(event.currentTarget.value)
                              }
                              onChange={(event) =>
                                applyCustomColor(event.currentTarget.value)
                              }
                              disabled={!originalPhoto}
                              className="absolute -inset-2 w-10 h-10 cursor-pointer border-0 p-0 bg-transparent"
                            />
                          </span>
                        ) : (
                          <span
                            className={cn(
                              'w-6 h-6 rounded-full shadow-sm mb-1.5 border-slate-300 dark:border-slate-600',
                              option.value === '#ffffff'
                                ? 'border-2'
                                : 'border',
                            )}
                            style={{ backgroundColor: option.swatch }}
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 leading-none">
                          {option.label}
                        </span>
                      </label>
                    ))}
                  </div>

                  <div
                    id="ai-bg-loading"
                    role="status"
                    aria-live="polite"
                    aria-hidden={!showAiLoading}
                    className={cn(
                      'bg-mirai-50 dark:bg-mirai-500/15 border border-mirai-200 dark:border-mirai-500/30 rounded-xl p-3.5 items-center gap-3',
                      showAiLoading ? 'flex' : 'hidden',
                    )}
                  >
                    <LoaderCircle
                      className="w-5 h-5 animate-spin text-mirai-600 dark:text-mirai-200 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="flex-1 text-left">
                      <p
                        id="ai-bg-status-title"
                        className="text-xs font-bold text-slate-900 dark:text-white"
                      >
                        {aiStatus.title}
                      </p>
                      <p
                        id="ai-bg-status-sub"
                        className="text-[11px] text-slate-600 dark:text-slate-300"
                      >
                        {aiStatus.sub}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="lg"
                    disabled={!originalPhoto}
                    onClick={() => handleStepChange(2)}
                    className="w-full"
                  >
                    <span>Lanjut Pilih Ukuran &amp; Layout A4</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : (
              <div id="step-2-panel" className="space-y-5">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-0.5">
                    2. Ukuran &amp; Layout Cetak A4
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pilih satu ukuran penuh atau campur beberapa ukuran sekaligus.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Pilih Ukuran &amp; Layout
                  </p>
                  <div className="grid grid-cols-1 gap-2.5">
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
                      icon={
                        <Layers
                          className="w-4 h-4 text-mirai-500/70"
                          aria-hidden="true"
                        />
                      }
                      className="items-center"
                    />
                  </div>
                </div>

                {layoutType === 'custom' ? (
                  <div
                    id="custom-controls"
                    className="p-4 rounded-xl bg-mirai-50/50 dark:bg-mirai-500/10 border border-mirai-200/70 dark:border-mirai-500/30 space-y-3"
                  >
                    <h4 className="text-xs font-bold text-mirai-700 dark:text-mirai-200 flex items-center gap-1.5">
                      <SlidersHorizontal
                        className="w-3.5 h-3.5"
                        aria-hidden="true"
                      />
                      <span>Atur Kuantitas Foto</span>
                    </h4>
                    <div className="space-y-2.5">
                      {MIX_QUEUE_ORDER.map((size) => (
                        <div
                          key={size}
                          className="flex items-center justify-between gap-3"
                        >
                          <label
                            htmlFor={`qty-${size}`}
                            className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Ukuran {size.replace('x', '×')} cm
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
                        <TriangleAlert
                          className="w-3.5 h-3.5 mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <p>
                          Kapasitas kertas A4 penuh! Sebagian foto terpotong.
                          Kurangi jumlah kuantitas.
                        </p>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Pilih Mode Warna Cetak
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                  <span>Kembali Edit Background</span>
                </Button>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 p-4 sm:p-6 md:p-7 bg-slate-50/50 dark:bg-canvas-dark/40 flex flex-col items-center justify-center min-h-[420px]">
            {!currentPhoto ? (
              <div id="preview-empty" className="text-center max-w-xs py-10">
                <div className="w-14 h-14 mx-auto mb-3.5 rounded-2xl bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center shadow-sm">
                  <ImageIcon className="w-6 h-6" aria-hidden="true" />
                </div>
                <p className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Pratinjau Pas Foto
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Unggah foto di sebelah kiri untuk mulai mengganti warna
                  background &amp; menyusun layout A4.
                </p>
              </div>
            ) : step === 1 ? (
              <div id="preview-single-active" className="w-full text-center">
                <div className="flex items-center justify-center gap-2 mb-4">
                  <Badge variant="indigo" dot>
                    Preview Pas Foto Satuan (HD)
                  </Badge>
                </div>

                <div className="relative inline-block mx-auto mb-5">
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    onClick={clearPhoto}
                    title="Hapus Foto"
                    aria-label="Hapus Foto"
                    className="!rounded-full absolute -top-3 -right-3 z-20 shadow-md border-2 border-white dark:border-surface-dark"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <div className="relative rounded-2xl overflow-hidden shadow-md border-4 border-white dark:border-slate-700 bg-white inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      id="single-photo-preview-img"
                      src={singlePreviewUrl ?? undefined}
                      alt="Preview Pas Foto"
                      className="w-auto h-auto max-w-[260px] max-h-[340px] object-contain block select-none"
                    />
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto mb-4">
                  Pastikan warna background sudah sesuai. Unduh satuan atau
                  lanjut susun ke kertas A4.
                </p>

                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={downloadSinglePhoto}
                  className="w-full max-w-[300px] mx-auto"
                >
                  <Download
                    className="w-4 h-4 text-mirai-500"
                    aria-hidden="true"
                  />
                  <span>Download Pas Foto Satuan (HD)</span>
                </Button>
              </div>
            ) : (
              <div id="preview-active" className="w-full text-center">
                <div className="flex items-center justify-center mb-3.5">
                  <Badge variant="emerald" dot>
                    Layout A4 Siap Cetak (300 DPI)
                  </Badge>
                </div>

                <div className="relative w-full max-w-[440px] mx-auto mb-5">
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    onClick={clearPhoto}
                    title="Hapus Foto"
                    aria-label="Hapus Foto"
                    className="!rounded-full absolute -top-3 -right-3 z-10 shadow-md border-2 border-white dark:border-surface-dark"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <canvas
                    ref={previewCanvasRef}
                    id="preview-canvas"
                    aria-label="Pratinjau layout pas foto A4 300 DPI"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 shadow-md"
                  />
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 max-w-[440px] mx-auto">
                  <Button
                    type="button"
                    id="btn-download"
                    size="lg"
                    onClick={() => {
                      void handleDownloadPdf();
                    }}
                    disabled={isDownloadingPdf}
                    className="w-full sm:flex-1"
                  >
                    {isDownloadingPdf ? (
                      <LoaderCircle
                        className="w-4 h-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <FileText className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>
                      {isDownloadingPdf
                        ? 'Menyimpan PDF...'
                        : 'Download PDF A4 (Siap Print)'}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={downloadSinglePhoto}
                    title="Unduh foto satuan"
                    className="shrink-0"
                  >
                    <ImageIcon
                      className="w-4 h-4 text-mirai-500"
                      aria-hidden="true"
                    />
                    <span>JPG Satuan</span>
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
