export const DPI = 300;
export const MM_TO_INCH = 25.4;
export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_PIXELS_W = Math.round((A4_WIDTH_MM / MM_TO_INCH) * DPI);
export const A4_PIXELS_H = Math.round((A4_HEIGHT_MM / MM_TO_INCH) * DPI);

export type PhotoSizeKey = '2x3' | '3x4' | '4x6';
export type LayoutType = PhotoSizeKey | 'custom';
export type ColorMode = 'color' | 'bw' | 'half';
export type BackgroundOption =
  | 'original'
  | '#db1514'
  | '#0054a6'
  | '#ffffff'
  | 'transparent'
  | 'custom';

export interface LayoutConfig {
  cols: number;
  rows: number;
  photoWidthMM: number;
  photoHeightMM: number;
  gapMM: number;
  targetRatio: number;
}

export const LAYOUT_CONFIG: Record<PhotoSizeKey, LayoutConfig> = {
  '2x3': {
    cols: 8,
    rows: 8,
    photoWidthMM: 20,
    photoHeightMM: 30,
    gapMM: 4,
    targetRatio: 2 / 3,
  },
  '3x4': {
    cols: 5,
    rows: 6,
    photoWidthMM: 30,
    photoHeightMM: 40,
    gapMM: 4,
    targetRatio: 3 / 4,
  },
  '4x6': {
    cols: 4,
    rows: 4,
    photoWidthMM: 40,
    photoHeightMM: 60,
    gapMM: 4,
    targetRatio: 4 / 6,
  },
};

export const PHOTO_SIZE_KEYS: PhotoSizeKey[] = ['2x3', '3x4', '4x6'];
// Mix layout flow order matches the prototype: largest to smallest.
export const MIX_QUEUE_ORDER: PhotoSizeKey[] = ['4x6', '3x4', '2x3'];
export const MIX_MAX_QUANTITY: Record<PhotoSizeKey, number> = {
  '4x6': 20,
  '3x4': 40,
  '2x3': 64,
};
export const MIX_DEFAULT_QUANTITY: Record<PhotoSizeKey, number> = {
  '4x6': 4,
  '3x4': 4,
  '2x3': 4,
};
export const MIX_MARGIN_MM = 12.7;
export const MIX_GAP_MM = 4;

export type MixQuantities = Record<PhotoSizeKey, number>;

export const DEFAULT_CUSTOM_BG = '#0090d4';

export interface BackgroundOptionConfig {
  value: BackgroundOption;
  label: string;
  swatch?: string;
}

export const BACKGROUND_OPTIONS: BackgroundOptionConfig[] = [
  { value: 'original', label: 'Asli' },
  { value: '#db1514', label: 'Merah', swatch: '#db1514' },
  { value: '#0054a6', label: 'Biru', swatch: '#0054a6' },
  { value: '#ffffff', label: 'Putih', swatch: '#ffffff' },
  { value: 'transparent', label: 'Transparan' },
  { value: 'custom', label: 'Custom' },
];

export function getBackgroundColor(
  option: BackgroundOption,
  customColor: string,
): string | null {
  if (option === 'original' || option === 'transparent') return null;
  if (option === 'custom') return customColor;
  return option;
}

export function getBackgroundLabel(option: BackgroundOption): string {
  switch (option) {
    case 'original':
      return 'Asli';
    case '#db1514':
      return 'Merah';
    case '#0054a6':
      return 'Biru';
    case '#ffffff':
      return 'Putih';
    case 'transparent':
      return 'Transparan';
    case 'custom':
      return 'Custom';
  }
}

export interface SingleSizeSpec {
  w: number;
  h: number;
  ratio: number;
  label: string;
}

export const SINGLE_SIZE_CM: Record<PhotoSizeKey, SingleSizeSpec> = {
  '2x3': { w: 2, h: 3, ratio: 2 / 3, label: '2 × 3 cm' },
  '3x4': { w: 3, h: 4, ratio: 3 / 4, label: '3 × 4 cm' },
  '4x6': { w: 4, h: 6, ratio: 4 / 6, label: '4 × 6 cm' },
};

export const DPI_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 300, label: '300 DPI — standar instansi' },
  { value: 600, label: '600 DPI — cetak sangat tajam' },
  { value: 200, label: '200 DPI' },
];
