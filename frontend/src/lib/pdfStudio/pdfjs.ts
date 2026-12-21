type PdfJsModule = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfJsModule> | null = null;

export const PDFJS_WORKER_SRC = '/pdfjs/pdf.worker.min.mjs';
export const PDFJS_CMAP_URL = '/pdfjs/cmaps/';
export const PDFJS_STANDARD_FONTS_URL = '/pdfjs/standard_fonts/';
export const PDFJS_WASM_URL = '/pdfjs/wasm/';

/** Load PDF.js lazily in the browser and point it at the locally served worker. */
export function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC;
      return pdfjs;
    });
  }
  return pdfjsPromise;
}
