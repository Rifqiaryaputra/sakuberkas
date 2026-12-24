import type { PDFDocument as PdfLibDocument, PDFFont } from 'pdf-lib';
import { getDisplayPageNumber } from './pageNumbers';
import {
  loadPdfJs,
  PDFJS_CMAP_URL,
  PDFJS_STANDARD_FONTS_URL,
  PDFJS_WASM_URL,
} from './pdfjs';
import type { OverlaySettings, PageItem, PdfSource } from './types';

export class PdfPasswordError extends Error {
  constructor() {
    super('PDF is password protected');
    this.name = 'PdfPasswordError';
  }
}

export async function loadPdfSource(
  bytes: Uint8Array,
  id: string,
  name: string,
): Promise<PdfSource> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    // PDF.js may transfer the buffer to its worker, so pass a copy.
    data: bytes.slice(0),
    cMapUrl: PDFJS_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDFJS_STANDARD_FONTS_URL,
    wasmUrl: PDFJS_WASM_URL,
  });

  try {
    const pdfjsDoc = await loadingTask.promise;
    return {
      id,
      name,
      bytes,
      pageCount: pdfjsDoc.numPages,
      pdfjsDoc,
    };
  } catch (error) {
    const errorName =
      typeof error === 'object' && error !== null && 'name' in error
        ? String((error as { name?: unknown }).name)
        : '';
    if (errorName === 'PasswordException') {
      throw new PdfPasswordError();
    }
    await loadingTask.destroy().catch(() => undefined);
    throw error;
  }
}

interface BuildPdfParams {
  pages: PageItem[];
  sources: Map<string, PdfSource>;
  overlay: OverlaySettings;
}

type OutputPage = Awaited<ReturnType<PdfLibDocument['addPage']>>;
type Degrees = (angle: number) => ReturnType<typeof import('pdf-lib').degrees>;
type Rgb = (r: number, g: number, b: number) => ReturnType<typeof import('pdf-lib').rgb>;

/** Normalize page rotation to 0, 90, 180 or 270. */
function normalizeRotation(angle: number): 0 | 90 | 180 | 270 {
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
}

/**
 * Map a point in displayed page space (u right, v down, both in points)
 * back to unrotated PDF user space. Viewers rotate pages clockwise.
 */
function mapDisplayPoint(
  u: number,
  v: number,
  pageWidth: number,
  pageHeight: number,
  rotation: number,
): { x: number; y: number } {
  switch (normalizeRotation(rotation)) {
    case 90:
      return { x: v, y: u };
    case 180:
      return { x: pageWidth - u, y: v };
    case 270:
      return { x: pageWidth - v, y: pageHeight - u };
    default:
      return { x: u, y: pageHeight - v };
  }
}

function drawWatermark(
  page: OutputPage,
  text: string,
  font: PDFFont,
  degrees: Degrees,
  rgb: Rgb,
  rotation: number,
  displayWidth: number,
  displayHeight: number,
  pageWidth: number,
  pageHeight: number,
) {
  const fontSize = Math.max(16, Math.min(displayWidth, displayHeight) * 0.11);
  const textWidth = font.widthOfTextAtSize(text, fontSize);
  const angle = Math.PI / 4;
  // Baseline origin so the rotated text box is centered on the visible page.
  const u = displayWidth / 2 - (textWidth / 2) * Math.cos(angle) + (fontSize / 2) * Math.sin(angle);
  const v = displayHeight / 2 + (textWidth / 2) * Math.sin(angle) + (fontSize / 2) * Math.cos(angle);
  const { x, y } = mapDisplayPoint(u, v, pageWidth, pageHeight, rotation);

  page.drawText(text, {
    x,
    y,
    size: fontSize,
    font,
    color: rgb(0.36, 0.42, 0.94),
    opacity: 0.16,
    rotate: degrees(45 + rotation),
  });
}

function drawNumber(
  page: OutputPage,
  label: string,
  overlay: OverlaySettings,
  font: PDFFont,
  rgb: Rgb,
  degrees: Degrees,
  rotation: number,
  displayWidth: number,
  displayHeight: number,
  pageWidth: number,
  pageHeight: number,
) {
  const shortSide = Math.min(displayWidth, displayHeight);
  const scale = Math.max(0.75, shortSide / 595);
  const margin =
    overlay.pageNumMargin === 'small'
      ? 10 * scale
      : overlay.pageNumMargin === 'large'
        ? 38 * scale
        : 22 * scale;
  const fontSize = Math.max(7, shortSide * 0.016);
  const textWidth = font.widthOfTextAtSize(label, fontSize);
  const isTop = overlay.pageNumPos.startsWith('top');

  let u = margin;
  if (overlay.pageNumPos.endsWith('center')) {
    u = (displayWidth - textWidth) / 2;
  } else if (overlay.pageNumPos.endsWith('right')) {
    u = displayWidth - margin - textWidth;
  }
  const v = isTop ? margin + fontSize : displayHeight - margin;
  const { x, y } = mapDisplayPoint(u, v, pageWidth, pageHeight, rotation);

  page.drawText(label, {
    x,
    y,
    size: fontSize,
    font,
    color: rgb(0.2, 0.25, 0.33),
    rotate: degrees(rotation),
  });
}

/** Build a brand-new PDF from the current workspace order and settings. */
export async function buildEditedPdf({
  pages,
  sources,
  overlay,
}: BuildPdfParams): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees } = await import('pdf-lib');
  const output = await PDFDocument.create();
  const sourceDocs = new Map<string, PdfLibDocument>();

  const watermarkFont = await output.embedFont(StandardFonts.HelveticaBold);
  const pageNumberFont = await output.embedFont(StandardFonts.Helvetica);
  const signatureFont = await output.embedFont(StandardFonts.HelveticaOblique);

  // pdf-lib wraps all existing content streams when scaling/translating a page,
  // and later draws append to its cached stream (inside those transforms).
  // Force a fresh top-level stream so overlays stay in page coordinates.
  function detachContentTarget(page: OutputPage) {
    const writable = page as unknown as {
      getContentStream?: (useExisting?: boolean) => unknown;
    };
    writable.getContentStream?.(false);
  }

  for (let index = 0; index < pages.length; index += 1) {
    const item = pages[index];
    const source = sources.get(item.sourceId);
    if (!source) continue;

    let sourceDoc = sourceDocs.get(item.sourceId);
    if (!sourceDoc) {
      sourceDoc = await PDFDocument.load(source.bytes);
      sourceDocs.set(item.sourceId, sourceDoc);
    }

    const [page] = await output.copyPages(sourceDoc, [item.sourceIndex]);
    output.addPage(page);

    if (item.landscape) {
      const { width, height } = page.getSize();
      if (height > width) {
        // Keep the content upright and fully visible on a wider sheet.
        const scale = width / height;
        page.setSize(height, width);
        page.scaleContent(scale, scale);
        page.translateContent((height - width * scale) / 2, 0);
        detachContentTarget(page);
      }
    }

    const baseRotation = normalizeRotation(page.getRotation().angle);
    const rotation = normalizeRotation(baseRotation + item.rotation);
    if (rotation !== baseRotation) {
      page.setRotation(degrees(rotation));
    }

    const { width, height } = page.getSize();

    if (item.crop) {
      const left = Math.min(40, Math.max(0, item.crop.left)) / 100;
      const right = Math.min(40, Math.max(0, item.crop.right)) / 100;
      const top = Math.min(40, Math.max(0, item.crop.top)) / 100;
      const bottom = Math.min(40, Math.max(0, item.crop.bottom)) / 100;

      // Crop margins are relative to the displayed (rotated) page.
      let cropX = width * left;
      let cropY = height * bottom;
      let cropWidth = width * (1 - left - right);
      let cropHeight = height * (1 - top - bottom);
      if (rotation === 90) {
        cropX = width * top;
        cropY = height * left;
        cropWidth = width * (1 - top - bottom);
        cropHeight = height * (1 - left - right);
      } else if (rotation === 180) {
        cropX = width * right;
        cropY = height * top;
      } else if (rotation === 270) {
        cropX = width * bottom;
        cropY = height * right;
        cropWidth = width * (1 - top - bottom);
        cropHeight = height * (1 - left - right);
      }

      page.setCropBox(
        cropX,
        cropY,
        Math.max(1, cropWidth),
        Math.max(1, cropHeight),
      );
    }

    const swap = rotation % 180 === 90;
    const displayWidth = swap ? height : width;
    const displayHeight = swap ? width : height;

    if (overlay.watermarkOn) {
      const text = overlay.watermarkText.trim() || 'WATERMARK';
      drawWatermark(
        page,
        text,
        watermarkFont,
        degrees,
        rgb,
        rotation,
        displayWidth,
        displayHeight,
        width,
        height,
      );
    }

    const pageNumber = getDisplayPageNumber(index + 1, pages.length, overlay);
    if (pageNumber) {
      drawNumber(
        page,
        pageNumber,
        overlay,
        pageNumberFont,
        rgb,
        degrees,
        rotation,
        displayWidth,
        displayHeight,
        width,
        height,
      );
    }

    if (item.signature) {
      const signature = item.signature;
      const u = (displayWidth * signature.x) / 100;
      const top = (displayHeight * signature.y) / 100;

      if (signature.kind === 'draw') {
        const png = await output.embedPng(signature.data);
        const drawWidth = (displayWidth * signature.w) / 100;
        const drawHeight = drawWidth * (png.height / png.width);
        const anchor = mapDisplayPoint(
          u,
          top + drawHeight,
          width,
          height,
          rotation,
        );
        page.drawImage(png, {
          x: anchor.x,
          y: anchor.y,
          width: drawWidth,
          height: drawHeight,
          rotate: degrees(rotation),
        });
      } else {
        const fontSize = Math.max(10, displayWidth * 0.032);
        const anchor = mapDisplayPoint(
          u,
          top + fontSize,
          width,
          height,
          rotation,
        );
        page.drawText(signature.data, {
          x: anchor.x,
          y: anchor.y,
          size: fontSize,
          font: signatureFont,
          color: rgb(0.06, 0.09, 0.16),
          rotate: degrees(rotation),
        });
      }
    }
  }

  return output.save();
}
