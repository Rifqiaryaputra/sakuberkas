'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';

interface CardConfig {
  startX: number;
  endX: number;
  startY: number;
  endY: number;
  startZ: number;
  endZ: number;
  startRotZ: number;
  endRotZ: number;
  startRotY: number;
  endRotY: number;
  startScale: number;
  endScale: number;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export function SakuHero3D() {
  const trackRef = useRef<HTMLElement | null>(null);
  const heroCopyRef = useRef<HTMLDivElement | null>(null);
  const stageHeadingRef = useRef<HTMLDivElement | null>(null);
  const scrollHintRef = useRef<HTMLDivElement | null>(null);
  const pocketRigRef = useRef<HTMLDivElement | null>(null);
  const pocketFrontRef = useRef<HTMLDivElement | null>(null);
  const pocketBackRef = useRef<HTMLDivElement | null>(null);
  const pocketShadowRef = useRef<HTMLDivElement | null>(null);
  const card0Ref = useRef<HTMLAnchorElement | null>(null);
  const card1Ref = useRef<HTMLAnchorElement | null>(null);
  const card2Ref = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    const heroCopy = heroCopyRef.current;
    const stageHeading = stageHeadingRef.current;
    const scrollHint = scrollHintRef.current;
    const pocketRig = pocketRigRef.current;
    const pocketFront = pocketFrontRef.current;
    const pocketBack = pocketBackRef.current;
    const pocketShadow = pocketShadowRef.current;
    const cards: Array<HTMLAnchorElement | null> = [
      card0Ref.current,
      card1Ref.current,
      card2Ref.current,
    ];

    if (!track || !pocketRig) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    const handleMotionChange = (event: MediaQueryListEvent) => {
      prefersReducedMotion = event.matches;
    };
    motionQuery.addEventListener('change', handleMotionChange);

    let targetP = 0;
    let currentP = 0;
    let mouseX = 0;
    let mouseY = 0;
    let curMX = 0;
    let curMY = 0;
    let hoveredCard = -1;
    const hoverMix = [0, 0, 0];
    let rafId = 0;

    const cardEnterHandlers: Array<() => void> = [];
    const cardLeaveHandlers: Array<() => void> = [];
    const cardFocusHandlers: Array<() => void> = [];
    const cardBlurHandlers: Array<() => void> = [];

    cards.forEach((el, idx) => {
      if (!el) return;
      const onEnter = () => {
        hoveredCard = idx;
      };
      const onLeave = () => {
        if (hoveredCard === idx) hoveredCard = -1;
      };
      const onFocus = () => {
        hoveredCard = idx;
      };
      const onBlur = () => {
        if (hoveredCard === idx) hoveredCard = -1;
      };
      cardEnterHandlers.push(onEnter);
      cardLeaveHandlers.push(onLeave);
      cardFocusHandlers.push(onFocus);
      cardBlurHandlers.push(onBlur);
      el.addEventListener('mouseenter', onEnter);
      el.addEventListener('mouseleave', onLeave);
      el.addEventListener('focus', onFocus);
      el.addEventListener('blur', onBlur);
    });

    function computeScrollProgress() {
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const scrollable = Math.max(1, track.offsetHeight - window.innerHeight);
      targetP = clamp(-rect.top / scrollable, 0, 1);
    }

    function render() {
      if (!track || !pocketRig) return;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const availH = Math.max(460, h - 64);
      const isDesktop = w >= 1024;
      const isSmall = w < 640;

      const p = prefersReducedMotion ? (targetP > 0.35 ? 1 : 0) : clamp(currentP, 0, 1);
      const heroFade = clamp(1 - p * 3.1, 0, 1);
      const openP = easeOutCubic(clamp((p - 0.12) / 0.72, 0, 1));
      const headingP = easeOutCubic(clamp((p - 0.56) / 0.34, 0, 1));

      if (heroCopy) {
        heroCopy.style.opacity = heroFade.toFixed(3);
        heroCopy.style.transform = `translate3d(0, ${(-28 * (1 - heroFade)).toFixed(1)}px, 0)`;
        heroCopy.style.pointerEvents = heroFade < 0.08 ? 'none' : 'auto';
      }

      if (scrollHint) {
        scrollHint.style.opacity = clamp(1 - p * 5, 0, 1).toFixed(3);
      }
      if (stageHeading) {
        stageHeading.style.opacity = headingP.toFixed(3);
        stageHeading.style.transform = `translate3d(0, ${(16 * (1 - headingP)).toFixed(1)}px, 0)`;
      }

      let startRigX = 0;
      let startRigY = 0;
      let endRigY = 26;
      let startRigScale = 1;
      let endRigScale = 1;

      // Safe area between the bottom of the stage heading and the center card.
      // Heading uses top-4 below sm and top-10 from sm up.
      const headingTop = w >= 640 ? 40 : 16;
      const headingHeight = stageHeading?.offsetHeight || (isSmall ? 58 : 72);
      const headingBottom = headingTop + headingHeight;
      const safeGap = isSmall ? 24 : 28;
      // Reserve room for the 28px hover lift + 5% hover scale on the center card.
      const hoverLift = 28;
      const hoverScale = 1.05;

      if (isDesktop) {
        startRigX = Math.min(265, w * 0.24);
        startRigY = 12;
        startRigScale = 0.94;

        // Shrink cards on short laptop viewports (e.g. 1366x768 with browser chrome).
        let desiredScale = 1.0;
        if (h < 620) desiredScale = 0.84;
        else if (h < 700) desiredScale = 0.88;
        else if (h < 780) desiredScale = 0.92;

        // Center card: height 330, top 8 inside a 360px rig, desktop endScale 1.12.
        const middleScale = 1.12;
        const denominator = 185 + 165 * middleScale * hoverScale;
        const maxFitScale =
          (availH - 8 - headingBottom - safeGap - 7 - hoverLift) / denominator;
        endRigScale = Math.max(0.76, Math.min(desiredScale, maxFitScale));

        const minCenterY =
          headingBottom +
          safeGap +
          7 +
          165 * middleScale * hoverScale * endRigScale +
          hoverLift;
        const maxCenterY = availH - 8 - 185 * endRigScale;
        endRigY = clamp(
          Math.max(42, minCenterY - availH / 2),
          0,
          Math.max(0, maxCenterY - availH / 2),
        );
      } else if (!isSmall) {
        // Tablet: use the same safe-area math as desktop with the tablet card scales.
        const copyH = heroCopy ? heroCopy.offsetHeight : 300;
        const freeTop = copyH + 24;
        const freeBottom = availH - 56;
        const freeH = Math.max(120, freeBottom - freeTop);
        const freeCenterY = freeTop + freeH / 2;

        const baseH = 360;
        startRigScale = clamp((freeH / baseH) * 0.92, 0.56, 0.86);
        startRigY = freeCenterY - availH / 2 + 12;

        let desiredScale = 0.92;
        if (h < 620) desiredScale = 0.85;
        const middleScale = 0.98;
        const denominator = 185 + 165 * middleScale * hoverScale;
        const maxFitScale =
          (availH - 8 - headingBottom - safeGap - 7 - hoverLift) / denominator;
        endRigScale = Math.max(0.76, Math.min(desiredScale, maxFitScale));

        const minCenterY =
          headingBottom +
          safeGap +
          7 +
          165 * middleScale * hoverScale * endRigScale +
          hoverLift;
        const maxCenterY = availH - 8 - 185 * endRigScale;
        endRigY = clamp(
          Math.max(38, minCenterY - availH / 2),
          0,
          Math.max(0, maxCenterY - availH / 2),
        );
      } else {
        const copyH = heroCopy ? heroCopy.offsetHeight : 260;
        const freeTop = copyH + 14;
        const freeBottom = availH - 44;
        const freeH = Math.max(120, freeBottom - freeTop);
        const freeCenterY = freeTop + freeH / 2;

        const baseH = 245;
        startRigScale = clamp((freeH / baseH) * 0.92, 0.56, 0.92);
        startRigY = freeCenterY - availH / 2 + 8;

        // Mobile: center card ends above the rig center (mobileTopY is negative).
        const desiredScale = 0.96;
        const middleScale = 1.02;
        const denominator = 122.5 + 84 * middleScale * hoverScale;
        const maxFitScale =
          (availH - 8 - headingBottom - safeGap - 26.5 - hoverLift) / denominator;
        endRigScale = Math.max(0.74, Math.min(desiredScale, maxFitScale));

        const minCenterY =
          headingBottom +
          safeGap +
          26.5 +
          84 * middleScale * hoverScale * endRigScale +
          hoverLift;
        const maxCenterY = availH - 8 - 122.5 * endRigScale;
        endRigY = clamp(
          Math.max(34, minCenterY - availH / 2),
          0,
          Math.max(0, maxCenterY - availH / 2),
        );
      }

      const rigX = lerp(startRigX, 0, openP);
      const rigY = lerp(startRigY, endRigY, openP);
      const rigScale = lerp(startRigScale, endRigScale, openP);

      const mouseFactor = isDesktop ? 1 : 0;
      const rigRotX = lerp(12, 3, openP) - curMY * 5 * mouseFactor;
      const rigRotY = lerp(isDesktop ? -16 : 0, 0, openP) + curMX * 7 * mouseFactor;

      pocketRig.style.transform =
        `translate3d(${rigX.toFixed(1)}px, ${rigY.toFixed(1)}px, 0) ` +
        `rotateX(${rigRotX.toFixed(2)}deg) ` +
        `rotateY(${rigRotY.toFixed(2)}deg) ` +
        `scale(${rigScale.toFixed(3)})`;

      const pocketDropY = lerp(0, isSmall ? 120 : 155, openP);
      const pocketFade = clamp(1 - openP * 1.35, 0, 1);

      if (pocketFront) {
        pocketFront.style.transform =
          `translate3d(0, ${pocketDropY.toFixed(1)}px, ${lerp(28, 36, openP).toFixed(1)}px) ` +
          `rotateX(${lerp(0, -24, openP).toFixed(2)}deg)`;
        pocketFront.style.opacity = pocketFade.toFixed(3);
      }

      if (pocketBack) {
        pocketBack.style.transform = `translate3d(0, ${(pocketDropY * 0.92).toFixed(1)}px, -12px)`;
        pocketBack.style.opacity = (pocketFade * 0.9).toFixed(3);
      }

      if (pocketShadow) {
        pocketShadow.style.transform =
          `translate3d(0, ${(pocketDropY * 0.85).toFixed(1)}px, -20px) ` +
          `scale(${lerp(1, 1.18, openP).toFixed(3)})`;
        pocketShadow.style.opacity = (pocketFade * 0.8).toFixed(3);
      }

      let cardConfigs: CardConfig[];

      if (isSmall) {
        const mobileSpreadX = Math.min(82, Math.max(70, (w - 170) / 2));
        const mobileTopY = availH < 640 ? -68 : -84;
        const mobileBotY = availH < 640 ? 96 : 106;

        cardConfigs = [
          {
            startX: -86,
            endX: -mobileSpreadX,
            startY: -6,
            endY: mobileBotY,
            startZ: 4,
            endZ: 12,
            startRotZ: -10,
            endRotZ: 0,
            startRotY: 0,
            endRotY: 6,
            startScale: 0.74,
            endScale: 0.96,
          },
          {
            startX: 0,
            endX: 0,
            startY: -14,
            endY: mobileTopY,
            startZ: 12,
            endZ: 34,
            startRotZ: 0,
            endRotZ: 0,
            startRotY: 0,
            endRotY: 0,
            startScale: 0.78,
            endScale: 1.02,
          },
          {
            startX: 86,
            endX: mobileSpreadX,
            startY: -6,
            endY: mobileBotY,
            startZ: 4,
            endZ: 12,
            startRotZ: 10,
            endRotZ: 0,
            startRotY: 0,
            endRotY: -6,
            startScale: 0.74,
            endScale: 0.96,
          },
        ];
      } else {
        const spreadX = isDesktop ? 260 : Math.min(215, Math.max(185, (w - 245) / 2));
        const pullUpY = -24;

        cardConfigs = [
          {
            startX: -142,
            endX: -spreadX,
            startY: -14,
            endY: pullUpY + 8,
            startZ: 4,
            endZ: 10,
            startRotZ: -10,
            endRotZ: 0,
            startRotY: 0,
            endRotY: isDesktop ? 14 : 8,
            startScale: 0.78,
            endScale: isDesktop ? 1.05 : 0.92,
          },
          {
            startX: 0,
            endX: 0,
            startY: -22,
            endY: pullUpY - 12,
            startZ: 12,
            endZ: 52,
            startRotZ: 0,
            endRotZ: 0,
            startRotY: 0,
            endRotY: 0,
            startScale: 0.82,
            endScale: isDesktop ? 1.12 : 0.98,
          },
          {
            startX: 142,
            endX: spreadX,
            startY: -14,
            endY: pullUpY + 8,
            startZ: 4,
            endZ: 10,
            startRotZ: 10,
            endRotZ: 0,
            startRotY: 0,
            endRotY: isDesktop ? -14 : -8,
            startScale: 0.78,
            endScale: isDesktop ? 1.05 : 0.92,
          },
        ];
      }

      cards.forEach((el, idx) => {
        if (!el) return;
        const cfg = cardConfigs[idx];
        const targetHover = hoveredCard === idx ? 1 : 0;
        hoverMix[idx] = prefersReducedMotion
          ? targetHover
          : lerp(hoverMix[idx], targetHover, 0.16);
        const hv = hoverMix[idx];

        const hoverLiftY = -28 * hv;
        const hoverBoostZ = 34 * hv;

        const x = lerp(cfg.startX, cfg.endX, openP);
        const y = lerp(cfg.startY, cfg.endY, openP) + hoverLiftY;
        const z = lerp(cfg.startZ, cfg.endZ, openP) + hoverBoostZ;
        const rz = lerp(cfg.startRotZ, cfg.endRotZ, openP) * (1 - hv * 0.45);
        const ry = lerp(cfg.startRotY, cfg.endRotY, openP) * (1 - hv * 0.5);
        const sc = lerp(cfg.startScale, cfg.endScale, openP) * (1 + 0.05 * hv);

        el.style.transform =
          `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) ` +
          `rotateY(${ry.toFixed(2)}deg) ` +
          `rotateZ(${rz.toFixed(2)}deg) ` +
          `scale(${sc.toFixed(3)})`;
        el.style.zIndex = hv > 0.12 ? '40' : idx === 1 ? '20' : '15';
      });
    }

    function animate() {
      currentP = lerp(currentP, targetP, 0.12);
      curMX = lerp(curMX, mouseX, 0.08);
      curMY = lerp(curMY, mouseY, 0.08);
      render();
      rafId = requestAnimationFrame(animate);
    }

    const handleMouseMove = (event: MouseEvent) => {
      mouseX = (event.clientX / window.innerWidth - 0.5) * 2;
      mouseY = (event.clientY / window.innerHeight - 0.5) * 2;
    };

    const handleMouseLeave = () => {
      mouseX = 0;
      mouseY = 0;
    };

    window.addEventListener('scroll', computeScrollProgress, { passive: true });
    window.addEventListener('resize', computeScrollProgress, { passive: true });
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    window.addEventListener('mouseleave', handleMouseLeave);

    computeScrollProgress();
    currentP = targetP;
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      motionQuery.removeEventListener('change', handleMotionChange);
      window.removeEventListener('scroll', computeScrollProgress);
      window.removeEventListener('resize', computeScrollProgress);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseleave', handleMouseLeave);
      cards.forEach((el, idx) => {
        if (!el) return;
        el.removeEventListener('mouseenter', cardEnterHandlers[idx]);
        el.removeEventListener('mouseleave', cardLeaveHandlers[idx]);
        el.removeEventListener('focus', cardFocusHandlers[idx]);
        el.removeEventListener('blur', cardBlurHandlers[idx]);
      });
    };
  }, []);

  return (
    <section id="sakuTrack" ref={trackRef} className="relative h-[220vh] md:h-[260vh]">
      <div className="sticky top-16 h-[calc(100svh-4rem)] w-full overflow-hidden flex items-start lg:items-center">
        <div className="relative w-full max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-start lg:items-center">
          {/* Teks Hero */}
          <div
            id="heroCopy"
            ref={heroCopyRef}
            className="relative z-30 w-full lg:w-1/2 pt-4 sm:pt-8 lg:pt-0 text-center lg:text-left will-change-transform"
          >
            <p className="text-xs sm:text-sm font-semibold text-mirai-600 dark:text-mirai-200">
              4 Alat Dokumen Terpadu • Cepat, Gratis &amp; Tanpa Ribet
            </p>
            <h1 className="mt-2.5 sm:mt-4 text-[1.75rem] sm:text-5xl font-extrabold tracking-tight leading-[1.12] text-slate-900 dark:text-white">
              Semua Alat Dokumen &amp; Pas Foto,{' '}
              <span className="text-[#4F5FE0] dark:text-mirai-200">Dalam Satu Saku</span>
            </h1>
            <p className="mt-3 sm:mt-5 max-w-lg mx-auto lg:mx-0 text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Tidak perlu berpindah puluhan halaman. Konversi format file, kelola dokumen PDF,
              scan dokumen langsung dari kamera HP, hingga buat pas foto A4 siap cetak langsung
              dari browser Anda.
            </p>
          </div>

          {/* Judul Stage 2 */}
          <div
            id="stageHeading"
            ref={stageHeadingRef}
            className="pointer-events-none absolute top-4 sm:top-10 inset-x-4 text-center z-20 opacity-0 will-change-transform"
          >
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-mirai-50 dark:bg-mirai-500/15 text-mirai-600 dark:text-mirai-200 text-xs font-bold border border-mirai-100 dark:border-mirai-500/20">
              Isi SakuBerkas
            </span>
            <h2 className="mt-1.5 sm:mt-2 text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Pilih alat yang Anda butuhkan
            </h2>
          </div>

          {/* PANGGUNG 3D */}
          <div className="pocket-stage isolate absolute inset-0 flex items-center justify-center pointer-events-none z-10">
            <div
              id="pocketRig"
              ref={pocketRigRef}
              className="pocket-rig relative w-[290px] sm:w-[440px] h-[245px] sm:h-[360px] pointer-events-none"
            >
              {/* Bayangan lantai */}
              <div
                id="pocketShadow"
                ref={pocketShadowRef}
                className="pocket-shadow absolute -bottom-5 inset-x-4 h-10 sm:h-12 rounded-full blur-md pointer-events-none"
              />

              {/* Dinding belakang saku */}
              <div
                id="pocketBack"
                ref={pocketBackRef}
                className="layer-3d absolute bottom-0 inset-x-0 h-[136px] sm:h-[196px] rounded-[24px] sm:rounded-[28px] bg-[#3F4CC8] dark:bg-[#2c3696] border border-mirai-500/40 shadow-xl pointer-events-none"
              >
                <div className="absolute inset-x-6 top-3 h-2 rounded-full bg-black/15" />
              </div>

              {/* KARTU 1: Konversi Dokumen */}
              <Link
                id="docCard0"
                ref={card0Ref}
                href="/konversi-dokumen"
                className="layer-3d doc-card pointer-events-auto group absolute left-1/2 top-4 w-[144px] sm:w-[222px] h-[168px] sm:h-[318px] -ml-[72px] sm:-ml-[111px] rounded-2xl bg-white dark:bg-surface-dark border border-slate-200 dark:border-slate-700 hover:border-mirai-500 shadow-xl shadow-slate-900/10 dark:shadow-black/40 p-3 sm:p-5 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold bg-mirai-100 text-mirai-700 dark:bg-mirai-500/20 dark:text-mirai-200">
                      DOCX
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">
                      Multi-Format
                    </span>
                  </div>
                  <h3 className="mt-2 sm:mt-2.5 text-xs sm:text-base font-extrabold leading-snug text-slate-900 dark:text-white">
                    Konversi Dokumen
                  </h3>

                  <div className="mt-2 sm:mt-3 p-1.5 sm:p-2.5 rounded-xl bg-mirai-50/80 dark:bg-mirai-500/10 flex items-center justify-center gap-1.5 sm:gap-2">
                    <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md bg-white dark:bg-slate-800 text-[9px] sm:text-[10px] font-extrabold text-rose-600 dark:text-rose-300 shadow-sm">
                      PDF
                    </span>
                    <span className="w-4 h-4 sm:w-5 sm:h-5 rounded-full bg-[#4F5FE0] text-white flex items-center justify-center text-[9px] sm:text-[10px]">
                      ⇄
                    </span>
                    <span className="px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md bg-white dark:bg-slate-800 text-[9px] sm:text-[10px] font-extrabold text-mirai-600 dark:text-mirai-200 shadow-sm">
                      DOCX
                    </span>
                  </div>

                  <p className="mt-2.5 text-[11px] sm:text-xs leading-relaxed text-slate-500 dark:text-slate-400 hidden sm:block">
                    Ubah PDF, Word, Excel, PPT, JPG hingga TXT secara bebas.
                  </p>
                  <div className="hidden sm:flex flex-wrap gap-1 mt-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Tukar Format
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Kompres
                    </span>
                  </div>
                </div>

                <div className="pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] sm:text-xs font-semibold text-mirai-600 dark:text-mirai-200">
                  <span>Buka Konverter</span>
                  <span className="group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </Link>

              {/* KARTU 2: PDF Studio */}
              <Link
                id="docCard1"
                ref={card1Ref}
                href="/pdf-studio"
                className="layer-3d doc-card pointer-events-auto group absolute left-1/2 top-2 w-[156px] sm:w-[232px] h-[176px] sm:h-[330px] -ml-[78px] sm:-ml-[116px] rounded-2xl bg-white dark:bg-surface-dark border-2 border-mirai-500/30 dark:border-mirai-500/40 hover:border-mirai-500 shadow-2xl shadow-[#4F5FE0]/15 dark:shadow-black/50 p-3 sm:p-5 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                      PDF
                    </span>
                    <span className="text-[10px] font-semibold text-mirai-600 dark:text-mirai-200 hidden sm:inline">
                      Lengkap
                    </span>
                  </div>
                  <h3 className="mt-2 sm:mt-2.5 text-xs sm:text-base font-extrabold leading-snug text-slate-900 dark:text-white">
                    PDF Studio
                  </h3>

                  <div className="mt-2 sm:mt-3 p-1.5 sm:p-2.5 rounded-xl bg-mirai-50/80 dark:bg-mirai-500/10 flex items-center justify-center gap-1.5">
                    <div className="w-6 h-8 sm:w-7 sm:h-10 rounded bg-white dark:bg-slate-800 shadow-sm p-1 space-y-1 -rotate-6">
                      <span className="block h-1 rounded bg-slate-200 dark:bg-slate-600" />
                      <span className="block h-1 w-2/3 rounded bg-slate-200 dark:bg-slate-600" />
                    </div>
                    <div className="w-7 h-9 sm:w-8 sm:h-11 rounded bg-white dark:bg-slate-800 shadow p-1 space-y-1 -translate-y-0.5 sm:-translate-y-1 ring-2 ring-mirai-500">
                      <span className="block h-1 rounded bg-[#C3CBFF] dark:bg-mirai-500/50" />
                      <span className="block h-1 w-3/4 rounded bg-slate-200 dark:bg-slate-600" />
                    </div>
                    <div className="w-6 h-8 sm:w-7 sm:h-10 rounded bg-white dark:bg-slate-800 shadow-sm p-1 space-y-1 rotate-6">
                      <span className="block h-1 rounded bg-slate-200 dark:bg-slate-600" />
                      <span className="block h-1 w-2/3 rounded bg-slate-200 dark:bg-slate-600" />
                    </div>
                  </div>

                  <p className="mt-2.5 text-[11px] sm:text-xs leading-relaxed text-slate-500 dark:text-slate-400 hidden sm:block">
                    Gabung, pisah, putar, crop, watermark, proteksi hingga tanda tangan digital.
                  </p>
                  <div className="hidden sm:flex flex-wrap gap-1 mt-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Merge &amp; Split
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Sign &amp; Protect
                    </span>
                  </div>
                </div>

                <div className="pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] sm:text-xs font-semibold text-mirai-600 dark:text-mirai-200">
                  <span>Buka PDF Studio</span>
                  <span className="group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </Link>

              {/* KARTU 3: Generator Pas Foto */}
              <Link
                id="docCard2"
                ref={card2Ref}
                href="/pas-foto"
                className="layer-3d doc-card pointer-events-auto group absolute left-1/2 top-4 w-[144px] sm:w-[222px] h-[168px] sm:h-[318px] -ml-[72px] sm:-ml-[111px] rounded-2xl bg-white dark:bg-surface-dark border border-slate-200 dark:border-slate-700 hover:border-mirai-500 shadow-xl shadow-slate-900/10 dark:shadow-black/40 p-3 sm:p-5 flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mirai-500/40"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-block px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                      JPG
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400 hidden sm:inline">
                      300 DPI
                    </span>
                  </div>
                  <h3 className="mt-2 sm:mt-2.5 text-xs sm:text-base font-extrabold leading-snug text-slate-900 dark:text-white">
                    Generator Pas Foto
                  </h3>

                  <div className="mt-2 sm:mt-3 p-1.5 sm:p-2 rounded-xl bg-mirai-50/80 dark:bg-mirai-500/10 flex justify-center">
                    <div className="w-16 sm:w-20 p-1 rounded bg-white shadow-sm grid grid-cols-3 gap-0.5">
                      <svg viewBox="0 0 30 40" className="w-full rounded-[2px]">
                        <rect width="30" height="40" fill="#DC2626" />
                        <circle cx="15" cy="16" r="7" fill="#fff" />
                        <path d="M3 40c0-9 5-14 12-14s12 5 12 14z" fill="#fff" />
                      </svg>
                      <svg viewBox="0 0 30 40" className="w-full rounded-[2px]">
                        <rect width="30" height="40" fill="#DC2626" />
                        <circle cx="15" cy="16" r="7" fill="#fff" />
                        <path d="M3 40c0-9 5-14 12-14s12 5 12 14z" fill="#fff" />
                      </svg>
                      <svg viewBox="0 0 30 40" className="w-full rounded-[2px]">
                        <rect width="30" height="40" fill="#2563EB" />
                        <circle cx="15" cy="16" r="7" fill="#fff" />
                        <path d="M3 40c0-9 5-14 12-14s12 5 12 14z" fill="#fff" />
                      </svg>
                    </div>
                  </div>

                  <p className="mt-2.5 text-[11px] sm:text-xs leading-relaxed text-slate-500 dark:text-slate-400 hidden sm:block">
                    Ganti background AI merah/biru, mix 2×3, 3×4, 4×6 ke lembar A4.
                  </p>
                  <div className="hidden sm:flex flex-wrap gap-1 mt-2.5">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      Merah / Biru
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                      A4 300 DPI
                    </span>
                  </div>
                </div>

                <div className="pt-2 sm:pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] sm:text-xs font-semibold text-mirai-600 dark:text-mirai-200">
                  <span>Buat Pas Foto</span>
                  <span className="group-hover:translate-x-1 transition-transform">→</span>
                </div>
              </Link>

              {/* Kantong depan SakuBerkas */}
              <div
                id="pocketFront"
                ref={pocketFrontRef}
                className="layer-3d absolute bottom-0 inset-x-0 h-[130px] sm:h-[190px] pointer-events-none"
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 500 200"
                  preserveAspectRatio="none"
                  className="w-full h-full drop-shadow-[0_22px_30px_rgba(79,95,224,0.32)]"
                >
                  <path
                    d="M0 0H150C165 45 205 62 250 62S335 45 350 0H500V110C500 162 458 200 405 200H95C42 200 0 162 0 110Z"
                    fill="#4F5FE0"
                  />
                  <path
                    d="M16 16H138C158 62 200 80 250 80S342 62 362 16H484V108C484 152 450 184 402 184H98C50 184 16 152 16 108Z"
                    fill="none"
                    stroke="#C3CBFF"
                    strokeWidth="2"
                    strokeDasharray="7 7"
                  />
                </svg>
                <span className="absolute inset-x-0 bottom-6 sm:bottom-10 text-center text-white text-lg sm:text-2xl font-extrabold tracking-tight">
                  SakuBerkas
                </span>
              </div>
            </div>
          </div>

          {/* Petunjuk scroll */}
          <div
            id="scrollHint"
            ref={scrollHintRef}
            className="pointer-events-none absolute bottom-3 sm:bottom-5 inset-x-0 flex justify-center z-20"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/90 dark:bg-surface-dark/90 backdrop-blur border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-500 dark:text-slate-400 shadow-sm">
              <span>Scroll untuk membuka isi saku</span>
              <span className="animate-nudge text-mirai-600 dark:text-mirai-200">↓</span>
            </div>
          </div>
        </div>
      </div>
      <div id="isi-saku" className="absolute bottom-0 inset-x-0 h-px pointer-events-none" aria-hidden="true" />
    </section>
  );
}
