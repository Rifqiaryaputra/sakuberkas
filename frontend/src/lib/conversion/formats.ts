/**
 * Format matrix for the Konversi Dokumen page (PRD KONV-1 s.d. KONV-12).
 *
 * "Client" conversions run entirely in the browser; "api" conversions are
 * sent to the SakuBerkas backend (FastAPI + ARQ).
 */

export type FormatId =
  | 'auto'
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'doc'
  | 'xls'
  | 'ppt'
  | 'jpg'
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'md';

export type EngineKind = 'client' | 'api';

export interface FormatOption {
  id: FormatId;
  label: string;
  /** Extensions that map to this format id. */
  extensions: string[];
  /** Short badge text (uppercase). */
  badge: string;
}

export const FORMAT_OPTIONS: FormatOption[] = [
  { id: 'auto', label: 'Deteksi Otomatis', extensions: [], badge: 'AUTO' },
  { id: 'pdf', label: 'PDF (.pdf)', extensions: ['pdf'], badge: 'PDF' },
  { id: 'docx', label: 'Word (.docx)', extensions: ['docx'], badge: 'DOCX' },
  { id: 'xlsx', label: 'Excel (.xlsx)', extensions: ['xlsx'], badge: 'XLSX' },
  { id: 'pptx', label: 'PowerPoint (.pptx)', extensions: ['pptx'], badge: 'PPTX' },
  { id: 'jpg', label: 'JPG (.jpg)', extensions: ['jpg', 'jpeg'], badge: 'JPG' },
  { id: 'png', label: 'PNG (.png)', extensions: ['png'], badge: 'PNG' },
  { id: 'webp', label: 'WebP (.webp)', extensions: ['webp'], badge: 'WEBP' },
  { id: 'md', label: 'Markdown (.md)', extensions: ['md'], badge: 'MD' },
];

/** Source formats that the UI can select in the DARI dropdown. */
export const SOURCE_FORMATS: FormatId[] = [
  'auto',
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'doc',
  'xls',
  'ppt',
  'jpg',
  'png',
  'webp',
];

/** Target formats selectable in the KE dropdown. */
export const TARGET_FORMATS: FormatId[] = [
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'jpg',
  'png',
  'webp',
  'md',
];

export const SOURCE_LABEL: Record<string, string> = {
  auto: 'Deteksi Otomatis',
  pdf: 'PDF (.pdf)',
  docx: 'Word (.docx)',
  xlsx: 'Excel (.xlsx)',
  pptx: 'PowerPoint (.pptx)',
  doc: 'Word 97-2003 (.doc)',
  xls: 'Excel 97-2003 (.xls)',
  ppt: 'PowerPoint 97-2003 (.ppt)',
  jpg: 'JPG (.jpg)',
  jpeg: 'JPEG (.jpeg)',
  png: 'PNG (.png)',
  webp: 'WebP (.webp)',
  md: 'Markdown (.md)',
};

export const TARGET_LABEL: Record<string, string> = {
  pdf: 'PDF (.pdf)',
  docx: 'Word (.docx)',
  xlsx: 'Excel (.xlsx)',
  pptx: 'PowerPoint (.pptx)',
  jpg: 'JPG (.jpg)',
  png: 'PNG (.png)',
  webp: 'WebP (.webp)',
  md: 'Markdown (.md)',
};

export const ACCEPT_ATTRIBUTE =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.md';

export const OFFICE_EXTENSIONS = new Set(['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt']);
export const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

/** Normalize the extension of a filename to the canonical format id. */
export function formatFromFilename(filename: string): FormatId | null {
  const ext = (filename.split('.').pop() ?? '').toLowerCase();
  if (!ext) return null;
  if (ext === 'jpeg') return 'jpg';
  const known: FormatId[] = [
    'pdf',
    'docx',
    'xlsx',
    'pptx',
    'doc',
    'xls',
    'ppt',
    'jpg',
    'png',
    'webp',
    'md',
  ];
  return (known as string[]).includes(ext) ? (ext as FormatId) : null;
}

export function extensionOf(filename: string): string {
  return (filename.split('.').pop() ?? '').toLowerCase();
}

export function baseNameOf(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '') || 'dokumen';
}

export interface ConversionPlan {
  engine: EngineKind;
  /** Backend target param when engine === 'api'. */
  apiTarget?: string;
  /** Description shown in the loading state. */
  description: string;
}

/**
 * Decide whether a conversion can run in the browser or must go to the API.
 * Returns null when the pair is not supported.
 */
export function planConversion(source: FormatId, target: FormatId): ConversionPlan | null {
  if (source === 'auto' || source === target) return null;

  // Image -> PDF: browser (pdf-lib)
  if (IMAGE_EXTENSIONS.has(source) && target === 'pdf') {
    return { engine: 'client', description: 'Membuat PDF di browser Anda' };
  }
  // PDF -> JPG/PNG: browser (PDF.js canvas)
  if (source === 'pdf' && (target === 'jpg' || target === 'png')) {
    return { engine: 'client', description: 'Merender gambar di browser Anda' };
  }
  // PDF -> Markdown: browser (PDF.js text extraction)
  if (source === 'pdf' && target === 'md') {
    return { engine: 'client', description: 'Mengekstrak teks di browser Anda' };
  }

  // Office -> PDF via LibreOffice (backend)
  if (OFFICE_EXTENSIONS.has(source) && target === 'pdf') {
    return { engine: 'api', apiTarget: 'pdf', description: 'Memproses via VPS API' };
  }
  // PDF -> DOCX / XLSX via backend (pdf2docx / pdfplumber+openpyxl)
  if (source === 'pdf' && (target === 'docx' || target === 'xlsx')) {
    return { engine: 'api', apiTarget: target, description: 'Memproses via VPS API' };
  }
  // PDF -> PPTX is not available on the backend
  return null;
}

/** Supported targets for a given source format (used to filter the KE dropdown). */
export function targetsForSource(source: FormatId): FormatId[] {
  return TARGET_FORMATS.filter((target) => planConversion(source, target) !== null);
}
