'use client';

import { ChangeEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  ScanLine,
  Zap,
} from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { cn } from '@/lib/utils';
import { detectDocumentQuad } from '@/lib/scanner/detect';
import { getCoverCropRect } from '@/lib/scanner/geometry';
import { warpDocumentCanvas } from '@/lib/scanner/warp';
import { renderProcessedPage } from '@/lib/scanner/render';
import { playShutterSound } from '@/lib/scanner/audio';
import type { Point, ScanFilter, ScannedPage } from '@/lib/scanner/types';

interface ScannerCameraProps {
  pages: ScannedPage[];
  filter: ScanFilter;
  onFilterChange: (filter: ScanFilter) => void;
  onCapture: (croppedCanvas: HTMLCanvasElement) => void;
  onImportFiles: (files: File[]) => Promise<void> | void;
  onDone: () => void;
  onBack: () => void;
}

const CAMERA_FILTERS: Array<{ value: ScanFilter; label: string }> = [
  { value: 'original', label: 'Asli' },
  { value: 'magic', label: 'Ditingkatkan' },
  { value: 'bw', label: 'H&P' },
];

export function ScannerCamera({
  pages,
  filter,
  onFilterChange,
  onCapture,
  onImportFiles,
  onDone,
  onBack,
}: ScannerCameraProps) {
  const { toast: showToast } = useToast();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flashRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const requestIdRef = useRef(0);
  const smoothedQuadRef = useRef<Point[] | null>(null);
  const missingFramesRef = useRef(0);
  const lastDetectTsRef = useRef(0);
  const detCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isCapturingRef = useRef(false);
  const focusHideTimerRef = useRef<number | null>(null);
  const focusResetTimerRef = useRef<number | null>(null);
  const facingRef = useRef<'environment' | 'user'>('environment');

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lastThumb, setLastThumb] = useState('');
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; key: number } | null>(
    null,
  );

  const lastPage = pages[pages.length - 1];

  useEffect(() => {
    if (!lastPage) {
      setLastThumb('');
      return;
    }
    const thumbCanvas = renderProcessedPage(lastPage, 160);
    setLastThumb(thumbCanvas.toDataURL('image/jpeg', 0.8));
  }, [lastPage]);

  function stopCamera() {
    requestIdRef.current += 1;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      try {
        video.pause();
      } catch {
        // Abaikan
      }
      video.srcObject = null;
    }
    smoothedQuadRef.current = null;
    missingFramesRef.current = 0;
    lastDetectTsRef.current = 0;
    setLocked(false);
  }

  async function enableContinuousAutofocus() {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return;

    try {
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        focusMode?: string[];
        exposureMode?: string[];
        whiteBalanceMode?: string[];
      };
      const adv: Record<string, unknown> = {};
      if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
        adv.focusMode = 'continuous';
      }
      if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) {
        adv.exposureMode = 'continuous';
      }
      if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) {
        adv.whiteBalanceMode = 'continuous';
      }
      if (Object.keys(adv).length > 0) {
        await track.applyConstraints({
          advanced: [adv],
        } as unknown as MediaTrackConstraints);
      }
    } catch {
      // Abaikan jika browser/perangkat tidak mendukung constraint lanjutan
    }
  }

  function drawViewfinderOverlay(cw: number, ch: number, dpr: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, cw, ch);

    // Garis panduan 3x3 tipis
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cw / 3, 0);
    ctx.lineTo(cw / 3, ch);
    ctx.moveTo((cw * 2) / 3, 0);
    ctx.lineTo((cw * 2) / 3, ch);
    ctx.moveTo(0, ch / 3);
    ctx.lineTo(cw, ch / 3);
    ctx.moveTo(0, (ch * 2) / 3);
    ctx.lineTo(cw, (ch * 2) / 3);
    ctx.stroke();

    // Reticle fokus tengah
    const fSize = Math.min(cw, ch) * 0.13;
    const fCorner = Math.max(9, fSize * 0.22);
    const fx = (cw - fSize) / 2;
    const fy = (ch - fSize) / 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(fx, fy + fCorner);
    ctx.lineTo(fx, fy);
    ctx.lineTo(fx + fCorner, fy);
    ctx.moveTo(fx + fSize - fCorner, fy);
    ctx.lineTo(fx + fSize, fy);
    ctx.lineTo(fx + fSize, fy + fCorner);
    ctx.moveTo(fx + fSize, fy + fSize - fCorner);
    ctx.lineTo(fx + fSize, fy + fSize);
    ctx.lineTo(fx + fSize - fCorner, fy + fSize);
    ctx.moveTo(fx + fCorner, fy + fSize);
    ctx.lineTo(fx, fy + fSize);
    ctx.lineTo(fx, fy + fSize - fCorner);
    ctx.stroke();

    // Poligon kertas + area luar diredupkan
    const quad = smoothedQuadRef.current;
    if (quad) {
      const pts = quad.map((p) => ({ x: p.x * cw, y: p.y * ch }));

      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.beginPath();
      ctx.rect(0, 0, cw, ch);
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fill('evenodd');
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.lineTo(pts[1].x, pts[1].y);
      ctx.lineTo(pts[2].x, pts[2].y);
      ctx.lineTo(pts[3].x, pts[3].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.06)';
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      for (const p of pts) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function startTrackingLoop() {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

    const tick = (now: number) => {
      if (!streamRef.current) return;
      rafRef.current = requestAnimationFrame(tick);

      const container = containerRef.current;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!container || !video || !canvas) return;

      const cw = container.clientWidth;
      const ch = container.clientHeight;
      if (cw === 0 || ch === 0 || video.videoWidth === 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (
        canvas.width !== Math.round(cw * dpr) ||
        canvas.height !== Math.round(ch * dpr)
      ) {
        canvas.width = Math.round(cw * dpr);
        canvas.height = Math.round(ch * dpr);
      }

      // Deteksi kertas ~12 FPS dengan grace period 18 frame
      if (now - lastDetectTsRef.current > 82) {
        lastDetectTsRef.current = now;
        const aspect = cw / ch;
        const detW = aspect >= 1 ? 200 : Math.max(120, Math.round(200 * aspect));
        const detH = aspect >= 1 ? Math.max(120, Math.round(200 / aspect)) : 200;

        if (!detCanvasRef.current) detCanvasRef.current = document.createElement('canvas');
        const detCanvas = detCanvasRef.current;
        if (detCanvas.width !== detW || detCanvas.height !== detH) {
          detCanvas.width = detW;
          detCanvas.height = detH;
        }
        const detCtx = detCanvas.getContext('2d', { willReadFrequently: true });
        if (detCtx) {
          const crop = getCoverCropRect(video.videoWidth, video.videoHeight, cw, ch);
          detCtx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, detW, detH);
          const imgData = detCtx.getImageData(0, 0, detW, detH);
          const detected = detectDocumentQuad(imgData, detW, detH);

          if (detected) {
            missingFramesRef.current = 0;
            if (!smoothedQuadRef.current) {
              smoothedQuadRef.current = detected;
            } else {
              const alpha = 0.35;
              smoothedQuadRef.current = smoothedQuadRef.current.map((p, i) => ({
                x: p.x + (detected[i].x - p.x) * alpha,
                y: p.y + (detected[i].y - p.y) * alpha,
              }));
            }
          } else {
            missingFramesRef.current += 1;
            if (missingFramesRef.current > 18) {
              smoothedQuadRef.current = null;
            }
          }
          setLocked(Boolean(smoothedQuadRef.current));
        }
      }

      drawViewfinderOverlay(cw, ch, dpr);
    };

    rafRef.current = requestAnimationFrame(tick);
  }

  async function startCamera(mode: 'environment' | 'user' = facingRef.current) {
    stopCamera();
    setError(null);
    setLoading(true);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setLoading(false);
      setError(
        'Browser Anda tidak mendukung akses kamera langsung. Silakan impor foto dari galeri.',
      );
      return;
    }

    const requestId = requestIdRef.current;
    try {
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (requestId !== requestIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setLoading(false);
      setTorchOn(false);
      await enableContinuousAutofocus();
      startTrackingLoop();
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      console.error('Camera start failed:', err);
      stopCamera();
      setLoading(false);
      setError(
        'Akses kamera ditolak atau tidak ditemukan. Pastikan izin kamera aktif (HTTPS), atau impor foto dari galeri.',
      );
    }
  }

  useEffect(() => {
    void startCamera('environment');
    return () => {
      stopCamera();
      if (focusHideTimerRef.current !== null) window.clearTimeout(focusHideTimerRef.current);
      if (focusResetTimerRef.current !== null) window.clearTimeout(focusResetTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function triggerTapFocus(clientX: number, clientY: number) {
    const stream = streamRef.current;
    const container = containerRef.current;
    const video = videoRef.current;
    if (!stream || !container || !video || video.videoWidth === 0) return;

    const rect = container.getBoundingClientRect();
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    setFocusPoint({ x: localX, y: localY, key: Date.now() });

    if (focusHideTimerRef.current !== null) window.clearTimeout(focusHideTimerRef.current);
    focusHideTimerRef.current = window.setTimeout(() => setFocusPoint(null), 1200);

    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return;

    const crop = getCoverCropRect(
      video.videoWidth,
      video.videoHeight,
      rect.width,
      rect.height,
    );
    const normX = Math.max(
      0,
      Math.min(1, (crop.sx + (localX / rect.width) * crop.sw) / video.videoWidth),
    );
    const normY = Math.max(
      0,
      Math.min(1, (crop.sy + (localY / rect.height) * crop.sh) / video.videoHeight),
    );

    try {
      const caps = track.getCapabilities() as MediaTrackCapabilities & {
        focusMode?: string[];
      };
      const modes = Array.isArray(caps.focusMode) ? caps.focusMode : [];

      if (modes.includes('single-shot')) {
        try {
          await track.applyConstraints({
            advanced: [
              {
                focusMode: 'single-shot',
                pointsOfInterest: [{ x: normX, y: normY }],
              },
            ],
          } as unknown as MediaTrackConstraints);
        } catch {
          await track.applyConstraints({
            advanced: [{ focusMode: 'single-shot' }],
          } as unknown as MediaTrackConstraints);
        }
        if (focusResetTimerRef.current !== null) {
          window.clearTimeout(focusResetTimerRef.current);
        }
        focusResetTimerRef.current = window.setTimeout(() => {
          void enableContinuousAutofocus();
        }, 1800);
      } else if (modes.includes('continuous')) {
        try {
          await track.applyConstraints({
            advanced: [
              {
                focusMode: 'continuous',
                pointsOfInterest: [{ x: normX, y: normY }],
              },
            ],
          } as unknown as MediaTrackConstraints);
        } catch {
          await track.applyConstraints({
            advanced: [{ focusMode: 'continuous' }],
          } as unknown as MediaTrackConstraints);
        }
      }
    } catch {
      // Tetap aman jika hardware hanya mendukung autofokus bawaan
    }
  }

  async function handleToggleTorch() {
    const stream = streamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') {
      showToast('Perangkat ini tidak mendukung kontrol flash di browser.', 'info');
      return;
    }
    const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
    if (!caps.torch) {
      showToast('Lampu flash tidak tersedia pada kamera ini.', 'info');
      return;
    }
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next }],
      } as unknown as MediaTrackConstraints);
      setTorchOn(next);
    } catch (err) {
      console.error('Torch error:', err);
      setTorchOn(false);
      showToast('Gagal menyalakan lampu flash.', 'error');
    }
  }

  function handleSwitchCamera() {
    const next = facingRef.current === 'environment' ? 'user' : 'environment';
    facingRef.current = next;
    setFacingMode(next);
    void startCamera(next);
  }

  async function captureFromCamera() {
    const stream = streamRef.current;
    const container = containerRef.current;
    const video = videoRef.current;
    if (
      !stream ||
      !container ||
      !video ||
      video.videoWidth === 0 ||
      isCapturingRef.current
    ) {
      return;
    }
    isCapturingRef.current = true;

    try {
      const cw = container.clientWidth;
      const ch = container.clientHeight;
      const crop = getCoverCropRect(video.videoWidth, video.videoHeight, cw, ch);

      const captureCanvas = document.createElement('canvas');
      captureCanvas.width = Math.round(crop.sw);
      captureCanvas.height = Math.round(crop.sh);
      const cCtx = captureCanvas.getContext('2d');
      if (!cCtx) return;
      cCtx.drawImage(
        video,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        captureCanvas.width,
        captureCanvas.height,
      );

      let quad = smoothedQuadRef.current
        ? smoothedQuadRef.current.map((p) => ({ ...p }))
        : null;
      if (!quad) {
        const smallW = 200;
        const smallH = Math.max(
          110,
          Math.round(200 * (captureCanvas.height / captureCanvas.width)),
        );
        const tmp = document.createElement('canvas');
        tmp.width = smallW;
        tmp.height = smallH;
        const tCtx = tmp.getContext('2d', { willReadFrequently: true });
        if (tCtx) {
          tCtx.drawImage(captureCanvas, 0, 0, smallW, smallH);
          quad = detectDocumentQuad(
            tCtx.getImageData(0, 0, smallW, smallH),
            smallW,
            smallH,
          );
        }
      }

      if (!quad) {
        showToast(
          'Kertas belum terdeteksi. Pastikan seluruh tepi dokumen terlihat hingga bingkai kuning muncul.',
          'error',
        );
        return;
      }

      playShutterSound();
      const flash = flashRef.current;
      if (flash) {
        flash.classList.remove('shutter-flash');
        void flash.offsetWidth;
        flash.classList.add('shutter-flash');
      }

      const croppedCanvas = warpDocumentCanvas(captureCanvas, quad, 1800);
      onCapture(croppedCanvas);
      showToast(
        `Halaman ${pages.length + 1} dipindai & dipotong otomatis.`,
        'success',
      );
    } catch (err) {
      console.error('Gagal memindai kamera:', err);
      showToast('Gagal memindai gambar dari kamera.', 'error');
    } finally {
      isCapturingRef.current = false;
    }
  }

  function handleGalleryChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) {
      void onImportFiles(files);
    }
  }

  return (
    <section className="fixed inset-0 z-50 h-dvh bg-black text-white flex flex-col select-none overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleGalleryChange}
      />

      <div
        ref={containerRef}
        className="relative flex-1 w-full min-h-0 bg-black overflow-hidden"
        onClick={(event) => {
          const target = event.target as HTMLElement;
          if (target.closest('button') || target.closest('a') || target.closest('input')) {
            return;
          }
          void triggerTapFocus(event.clientX, event.clientY);
        }}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover"
        />

        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        <div
          ref={flashRef}
          className="absolute inset-0 bg-white opacity-0 pointer-events-none"
        />

        {focusPoint ? (
          <div
            key={focusPoint.key}
            className="absolute w-16 h-16 pointer-events-none z-20 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${focusPoint.x}px`, top: `${focusPoint.y}px` }}
          >
            <div className="focus-reticle-active w-full h-full border-2 border-amber-400 rounded-lg shadow-[0_0_12px_rgba(250,204,21,0.6)] relative">
              <span className="absolute top-1/2 left-1/2 w-1.5 h-1.5 -translate-x-1/2 -translate-y-1/2 bg-amber-400 rounded-full" />
            </div>
          </div>
        ) : null}

        {/* Bar atas */}
        <div className="absolute top-0 inset-x-0 z-20 px-4 pt-4 pb-6 bg-gradient-to-b from-black/70 via-black/30 to-transparent flex items-center justify-between">
          <button
            type="button"
            title="Kembali"
            aria-label="Kembali"
            onClick={onBack}
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-[11px] sm:text-xs font-semibold">
            <ScanLine className="w-3.5 h-3.5 text-mirai-200" aria-hidden="true" />
            Scan Dokumen
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              title="Lampu Flash"
              aria-label="Lampu Flash"
              aria-pressed={torchOn}
              onClick={() => void handleToggleTorch()}
              className={cn(
                'w-10 h-10 rounded-full backdrop-blur-md border border-white/15 flex items-center justify-center transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500',
                torchOn
                  ? 'bg-amber-400/25 text-amber-300'
                  : 'bg-black/45 hover:bg-black/70 text-white',
              )}
            >
              <Zap className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Ganti Kamera"
              aria-label="Ganti Kamera"
              onClick={handleSwitchCamera}
              disabled={facingMode === 'user' && loading}
              className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/70 backdrop-blur-md border border-white/15 flex items-center justify-center text-white transition active:scale-95 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500"
            >
              <RefreshCw className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Pil filter cepat */}
        <div className="absolute top-16 inset-x-0 z-20 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-full bg-black/55 backdrop-blur-md border border-white/15 shadow-lg">
            {CAMERA_FILTERS.map((item) => {
              const active = filter === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => onFilterChange(item.value)}
                  className={cn(
                    'px-3.5 py-1 rounded-full text-[11px] sm:text-xs whitespace-nowrap transition',
                    active
                      ? 'bg-white text-slate-900 font-bold shadow-sm'
                      : 'text-slate-300 hover:text-white font-semibold',
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Status pelacakan */}
        <div className="absolute bottom-4 inset-x-0 z-20 flex justify-center px-4 pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] sm:text-xs font-medium text-slate-200 shadow-md">
            <span
              className={cn(
                'w-2 h-2 rounded-full transition-colors',
                locked
                  ? 'bg-amber-400 shadow-[0_0_8px_#facc15]'
                  : 'bg-slate-400',
              )}
            />
            <span>
              {locked
                ? 'Dokumen terkunci • Ketuk tombol pindai'
                : 'Arahkan kamera ke kertas...'}
            </span>
          </div>
        </div>

        {/* Loading */}
        {loading && !error ? (
          <div className="absolute inset-0 z-30 bg-black/90 flex flex-col items-center justify-center gap-3">
            <LoaderCircle
              className="w-9 h-9 text-mirai-500 animate-spin"
              aria-hidden="true"
            />
            <p className="text-sm text-slate-300 font-medium">
              Menyiapkan kamera scanner...
            </p>
          </div>
        ) : null}

        {/* Fallback */}
        {error ? (
          <div className="absolute inset-0 z-30 bg-canvas-dark flex flex-col items-center justify-center p-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-mirai-500/15 border border-mirai-500/30 text-mirai-200 flex items-center justify-center mb-4">
              <ScanLine className="w-8 h-8" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-white mb-2">
              Kamera Tidak Dapat Diakses
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xs mb-6 leading-relaxed">
              {error}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => void startCamera(facingRef.current)}
                className="px-5 py-2.5 rounded-xl bg-mirai-500 hover:bg-mirai-600 text-white text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-semibold border border-white/15 transition"
              >
                Impor dari Galeri
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Bar kontrol bawah */}
      <div className="shrink-0 bg-black px-6 pt-4 pb-6 border-t border-white/10">
        <div className="max-w-md mx-auto grid grid-cols-3 items-center">
          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center gap-1.5 text-slate-300 hover:text-white transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500 rounded-xl"
            >
              <span className="w-11 h-11 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
              </span>
              <span className="text-[11px] font-medium">Impor</span>
            </button>
          </div>

          <div className="flex justify-center">
            <button
              type="button"
              aria-label="Pindai Dokumen"
              onClick={() => void captureFromCamera()}
              disabled={loading || Boolean(error)}
              className="group relative w-[72px] h-[72px] rounded-full border-[4px] border-white p-1 flex items-center justify-center transition-transform active:scale-90 disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500"
            >
              <span
                className={cn(
                  'w-full h-full rounded-full transition-colors shadow-inner',
                  locked
                    ? 'bg-amber-300 group-hover:bg-amber-200'
                    : 'bg-white group-hover:bg-slate-100',
                )}
              />
            </button>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onDone}
              disabled={pages.length === 0}
              className="group flex items-center gap-2.5 disabled:opacity-35 disabled:cursor-not-allowed transition active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500 rounded-full"
              title="Selesai"
              aria-label="Selesai"
            >
              {pages.length > 0 && lastThumb ? (
                <div className="relative w-11 h-12 rounded-lg overflow-hidden border-2 border-white/80 bg-white shadow-md">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={lastThumb}
                    alt="Hasil terakhir"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-mirai-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
                    {pages.length}
                  </span>
                </div>
              ) : null}
              <span
                className={cn(
                  'w-11 h-11 rounded-full flex items-center justify-center transition-colors',
                  pages.length > 0
                    ? 'bg-mirai-500 text-white shadow-lg shadow-mirai-500/30'
                    : 'bg-white/10 border border-white/15 text-white',
                )}
              >
                <Check className="w-5 h-5" strokeWidth={2.5} aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
